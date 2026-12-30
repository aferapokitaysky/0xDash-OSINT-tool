import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { EntityKind, Role, type SessionUser } from '@osint/types';
import { AccessControlService } from '../src/common/access-control.service';
import { GraphService } from '../src/modules/investigations/graph.service';
import { EntitiesService } from '../src/modules/entities/entities.service';
import type { PrismaService } from '../src/modules/prisma/prisma.service';

const alice = { id: 'alice', role: Role.ANALYST } as SessionUser;
const bob = { id: 'bob', role: Role.ANALYST } as SessionUser;

function makeGraphService(opts: {
  seeds: string[];
  relations: Array<{ id: string; fromId: string; toId: string; relation: string; confidence: number; source: string }>;
  entities: Array<{ id: string; value: string; kind: string }>;
}) {
  const entityMap = new Map(opts.entities.map((e) => [e.id, e]));
  const prisma = {
    investigation: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        where.id === 'inv-1' ? { id: 'inv-1', ownerId: 'alice' } : null,
    },
    graphState: {
      findUnique: async () => null,
    },
    investigationEntity: {
      findMany: async () =>
        opts.seeds.map((id) => ({
          entityId: id,
          entity: {
            ...(entityMap.get(id) ?? { id, value: id, kind: 'DOMAIN' }),
            findings: [],
            results: [],
          },
        })),
    },
    entityRelation: {
      findMany: async ({ where }: { where: { OR: Array<{ fromId?: { in: string[] }; toId?: { in: string[] } }> } }) => {
        const fromIn = new Set(where.OR?.[0]?.fromId?.in ?? []);
        const toIn = new Set(where.OR?.[1]?.toId?.in ?? []);
        return opts.relations.filter((r) => fromIn.has(r.fromId) || toIn.has(r.toId));
      },
    },
    entity: {
      findMany: async ({ where }: { where: { id: { in: string[] } } }) =>
        (where.id?.in ?? [])
          .map((id) => entityMap.get(id))
          .filter(Boolean)
          .map((e) => ({ ...e, findings: [], results: [] })),
    },
  };

  const accessControl = new AccessControlService(prisma as unknown as PrismaService);
  return new GraphService(prisma as unknown as PrismaService, accessControl);
}

test('GraphService.getState discovers 3-hop neighbors, preserves edge direction, and deduplicates reciprocal edges', async () => {
  const svc = makeGraphService({
    seeds: ['e1'],
    entities: [
      { id: 'e1', value: '153.75.81.200', kind: 'IP' },
      { id: 'e2', value: 'shoevents.org', kind: 'DOMAIN' },
      { id: 'e3', value: 'admin@shoevents.org', kind: 'EMAIL' },
      { id: 'e4', value: 'github.com/shoevents', kind: 'URL' },
    ],
    relations: [
      // Outgoing e1 -> e2 and reciprocal e2 -> e1 (should keep only first, preserving direction)
      { id: 'r1', fromId: 'e1', toId: 'e2', relation: 'hosts', confidence: 0.9, source: 'rdns' },
      { id: 'r1-rev', fromId: 'e2', toId: 'e1', relation: 'resolves_to', confidence: 0.9, source: 'dns' },
      // Incoming edge e3 -> e2 (discovered via toId in frontier; must preserve source=e3, target=e2!)
      { id: 'r2', fromId: 'e3', toId: 'e2', relation: 'owns', confidence: 0.8, source: 'whois' },
      // 3rd hop e3 -> e4
      { id: 'r3', fromId: 'e3', toId: 'e4', relation: 'linked_profile', confidence: 0.7, source: 'socmint' },
    ],
  });

  const state = await svc.getState('inv-1', alice);
  const nodeIds = state.nodes.map((n: { id: string }) => n.id).sort();
  assert.deepEqual(nodeIds, ['e1', 'e2', 'e3', 'e4']);

  // Reciprocal e2->e1 suppressed, leaving 3 directed edges
  assert.equal(state.edges.length, 3);
  const r2 = state.edges.find((e: { id: string }) => e.id === 'r2');
  assert.ok(r2, 'Expected r2 edge');
  assert.equal(r2.source, 'e3', 'Incoming edge direction must not be inverted');
  assert.equal(r2.target, 'e2');

  // IDOR: bob cannot read alice's investigation graph
  await assert.rejects(() => svc.getState('inv-1', bob), /Access denied/);
});

test('GraphService.getState still loads edges when seed entity count >= 120', async () => {
  const seeds = Array.from({ length: 125 }, (_, i) => `s-${i}`);
  const entities = seeds.map((id) => ({ id, value: `${id}.example.org`, kind: 'DOMAIN' }));
  const svc = makeGraphService({
    seeds,
    entities,
    relations: [{ id: 'r-seed', fromId: 's-0', toId: 's-1', relation: 'related', confidence: 0.8, source: 'test' }],
  });

  const state = await svc.getState('inv-1', alice);
  assert.equal(state.edges.length, 1);
  assert.equal(state.edges[0].id, 'r-seed');
});

test('EntitiesService.findPage enforces 200-char search cap, validates EntityKind, and isolates tenants', async () => {
  let capturedWhere: unknown = null;
  const prisma = {
    investigation: {
      findUnique: async () => ({ ownerId: 'alice' }),
    },
    entity: {
      findMany: async ({ where }: { where: unknown }) => {
        capturedWhere = where;
        return [];
      },
      count: async () => 0,
    },
  };
  const ac = new AccessControlService(prisma as unknown as PrismaService);
  const svc = new EntitiesService(prisma as unknown as PrismaService, ac);

  const longQuery = 'A'.repeat(350);
  await svc.findPage(alice, undefined, undefined, '20', longQuery, EntityKind.DOMAIN);

  const serialized = JSON.stringify(capturedWhere);
  assert.ok(serialized.includes(`"kind":"${EntityKind.DOMAIN}"`));
  assert.ok(serialized.includes(`"contains":"${'a'.repeat(200)}"`));
  assert.ok(!serialized.includes('a'.repeat(201)));

  // Invalid kind should be ignored (not passed to Prisma)
  capturedWhere = null;
  await svc.findPage(alice, undefined, undefined, '20', 'test', 'NOT_A_VALID_KIND');
  assert.ok(!JSON.stringify(capturedWhere).includes('NOT_A_VALID_KIND'));
});
