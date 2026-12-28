import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { InvestigationsService } from '../src/modules/investigations/investigations.service';
import type { PrismaService } from '../src/modules/prisma/prisma.service';
import type { AccessControlService } from '../src/common/access-control.service';
import type { ProvidersService } from '../src/modules/providers/providers.service';
import type { ProviderRegistry } from '../src/modules/providers/provider.registry';
import type { GraphService } from '../src/modules/investigations/graph.service';
import { Role, type SessionUser } from '@osint/types';

const user = { id: 'user', role: Role.ADMIN } as SessionUser;

test('Pivot выбирает доступные карточки и пропускает свежие результаты', async () => {
  const requests: Array<{ id: string; providers: string[] }> = [];
  const prisma = {
    entity: { findMany: async () => [{ id: 'root', kind: 'IP' }, { id: 'neighbor', kind: 'DOMAIN' }] },
    providerResult: { findMany: async () => [{ entityId: 'root', provider: 'fresh', status: 'OK', fetchedAt: new Date() }] },
    activityLog: { create: async () => ({}) },
  };
  const graph = { getState: async () => ({ nodes: [{ id: 'root' }, { id: 'neighbor' }], edges: [{ source: 'root', target: 'neighbor' }] }) };
  const registry = { getProvidersForEntity: () => [{ meta: { name: 'fresh' } }, { meta: { name: 'missing' } }] };
  const providers = { requestEnrichment: async (id: string, dto: { providers: string[] }) => { requests.push({ id, providers: dto.providers }); return { jobId: id }; } };
  const service = new InvestigationsService(prisma as unknown as PrismaService, { canAccessInvestigation: async () => true } as unknown as AccessControlService, providers as unknown as ProvidersService, registry as unknown as ProviderRegistry, graph as unknown as GraphService);
  const result = await service.runPivotPlaybook('board', 'root', user);
  assert.deepEqual(requests, [{ id: 'root', providers: ['missing'] }, { id: 'neighbor', providers: ['fresh', 'missing'] }]);
  assert.equal(result.jobs.length, 2);
  await assert.rejects(() => service.runPivotPlaybook('board', 'outside', user), /not part of this investigation/);
});

test('Pivot сообщает об ошибке очереди и не запускает проверки без доступа', async () => {
  let requests = 0;
  const prisma = {
    entity: { findMany: async () => [{ id: 'root', kind: 'IP' }] },
    providerResult: { findMany: async () => [] },
    activityLog: { create: async () => ({}) },
  };
  const graph = { getState: async () => ({ nodes: [{ id: 'root' }], edges: [] }) };
  const registry = { getProvidersForEntity: () => [{ meta: { name: 'provider' } }] };
  const providers = { requestEnrichment: async () => { requests++; throw new Error('queue unavailable'); } };
  const access = { canAccessInvestigation: async () => true };
  const service = new InvestigationsService(prisma as unknown as PrismaService, access as unknown as AccessControlService, providers as unknown as ProvidersService, registry as unknown as ProviderRegistry, graph as unknown as GraphService);
  const result = await service.runPivotPlaybook('board', 'root', user);
  assert.deepEqual(result.failedEntityIds, ['root']);
  assert.equal(result.queuedCount, 0);
  access.canAccessInvestigation = async () => false;
  await assert.rejects(() => service.runPivotPlaybook('board', 'root', user), /Access denied/);
  assert.equal(requests, 1);
});
