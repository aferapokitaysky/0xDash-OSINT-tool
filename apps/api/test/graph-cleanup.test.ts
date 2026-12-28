import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Role, type SessionUser } from '@osint/types';
import { GraphService } from '../src/modules/investigations/graph.service';
import type { PrismaService } from '../src/modules/prisma/prisma.service';
import type { AccessControlService } from '../src/common/access-control.service';

const adminUser = { id: 'admin-1', role: Role.ADMIN } as SessionUser;
const analystUser = { id: 'analyst-1', role: Role.ANALYST } as SessionUser;

function createCleanupHarness(accessAllowed = true) {
  const deletedResultIds: string[] = [];
  const deletedEntityIds: string[] = [];
  let graphUpdatedData: Record<string, unknown> | null = null;
  let auditLogged = false;

  const prisma = {
    providerResult: {
      findMany: async () => [
        // Ordered newest -> oldest
        { id: 'new', entityId: 'ent-1', provider: 'whois', status: 'OK' },
        { id: 'dup', entityId: 'ent-1', provider: 'whois', status: 'OK' },
        { id: 'err', entityId: 'ent-1', provider: 'crtsh', status: 'ERROR' },
      ],
      deleteMany: async ({ where }: { where: { id: { in: string[] } } }) => {
        deletedResultIds.push(...where.id.in);
        return { count: where.id.in.length };
      },
    },
    entity: {
      findMany: async () => [
        { id: 'orphan-1', kind: 'DOMAIN', value: 'orphan.example' },
        { id: 'orphan-2', kind: 'IP', value: '1.2.3.4' },
      ],
      deleteMany: async ({ where }: { where: { id: { in: string[] } } }) => {
        deletedEntityIds.push(...where.id.in);
        return { count: where.id.in.length };
      },
    },
    graphState: {
      findUnique: async () => ({
        investigationId: 'inv-1',
        data: {
          positions: {
            'ent-1': { x: 100, y: 100 },
            'res-new': { x: 200, y: 100 },
            'ghost-entity-999': { x: 999, y: 999 },
          },
          notes: [{ id: 'note-1', title: 'Keep me', body: 'Important' }],
          manualEdges: [
            { id: 'edge-ok', source: 'ent-1', target: 'note-1' },
            { id: 'edge-broken', source: 'ent-1', target: 'ghost-entity-999' },
          ],
        },
      }),
      update: async ({ data }: { data: { data: Record<string, unknown> } }) => {
        graphUpdatedData = data.data;
        return {};
      },
    },
    activityLog: {
      create: async () => {
        auditLogged = true;
        return {};
      },
    },
  };

  const access = {
    canAccessInvestigation: async () => accessAllowed,
  };

  const service = new GraphService(
    prisma as unknown as PrismaService,
    access as unknown as AccessControlService,
  );
  // Stub getState to return active board nodes
  (service as unknown as { getState: () => Promise<unknown> }).getState = async () => ({
    nodes: [
      {
        id: 'ent-1',
        results: [{ id: 'new' }, { id: 'dup' }, { id: 'err' }],
      },
    ],
  });

  return {
    service,
    getState: () => ({ deletedResultIds, deletedEntityIds, graphUpdatedData, auditLogged }),
  };
}

test('cleanupBoard в режиме dryRun считает мусор точно и ничего не удаляет', async () => {
  const { service, getState } = createCleanupHarness(true);
  const res = await service.cleanupBoard('inv-1', adminUser, { dryRun: true, pruneOrphans: false });

  assert.equal(res.dryRun, true);
  assert.equal(res.deduplicatedResults, 1);
  assert.equal(res.removedFailedResults, 1);
  assert.equal(res.prunedGraphKeys, 1);
  assert.equal(res.prunedManualEdges, 1);
  assert.equal(res.prunedOrphanedEntities, 2);
  assert.equal(res.orphanSamples.length, 2);

  const state = getState();
  assert.deepEqual(state.deletedResultIds, []);
  assert.deepEqual(state.deletedEntityIds, []);
  assert.equal(state.graphUpdatedData, null);
  assert.equal(state.auditLogged, false);
});

test('cleanupBoard выборочно удаляет только отмеченные категории и сохраняет активные карточки и заметки', async () => {
  const { service, getState } = createCleanupHarness(true);
  const res = await service.cleanupBoard('inv-1', adminUser, {
    dryRun: false,
    deduplicateResults: true,
    removeFailedResults: false,
    pruneGraphGhosts: true,
    pruneOrphans: false,
  });

  assert.equal(res.dryRun, false);
  assert.equal(res.deduplicatedResults, 1);
  assert.equal(res.removedFailedResults, 0);
  assert.equal(res.prunedGraphKeys, 1);
  assert.equal(res.prunedManualEdges, 1);
  assert.equal(res.prunedOrphanedEntities, 0);

  const state = getState();
  assert.deepEqual(state.deletedResultIds, ['dup']);
  assert.deepEqual(state.deletedEntityIds, []);
  assert.equal(state.auditLogged, true);

  const updatedPositions = (state.graphUpdatedData?.positions ?? {}) as Record<string, unknown>;
  assert.ok('ent-1' in updatedPositions, 'Активная сущность должна сохраниться');
  assert.ok('res-new' in updatedPositions, 'Свежий результат провайдера должен сохраниться');
  assert.ok(!('ghost-entity-999' in updatedPositions), 'Призрачная координата должна удалиться');

  const updatedEdges = (state.graphUpdatedData?.manualEdges ?? []) as Array<{ id: string }>;
  assert.deepEqual(updatedEdges.map((e) => e.id), ['edge-ok']);
});

test('cleanupBoard запрещает не-ADMIN удалять сирот БД и блокирует доступ без прав на доску', async () => {
  const { service, getState } = createCleanupHarness(true);
  const res = await service.cleanupBoard('inv-1', analystUser, {
    dryRun: false,
    deduplicateResults: false,
    removeFailedResults: false,
    pruneGraphGhosts: false,
    pruneOrphans: true,
  });
  assert.equal(res.prunedOrphanedEntities, 0);
  assert.deepEqual(getState().deletedEntityIds, []);

  const denied = createCleanupHarness(false);
  await assert.rejects(
    () => denied.service.cleanupBoard('inv-1', analystUser, { dryRun: true }),
    /Access denied/,
  );
});
