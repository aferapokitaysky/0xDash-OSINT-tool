import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Role, type SessionUser } from '@osint/types';
import { EntitiesService } from '../src/modules/entities/entities.service';
import { InvestigationsService } from '../src/modules/investigations/investigations.service';
import type { PrismaService } from '../src/modules/prisma/prisma.service';
import type { AccessControlService } from '../src/common/access-control.service';
import type { ProvidersService } from '../src/modules/providers/providers.service';
import type { ProviderRegistry } from '../src/modules/providers/provider.registry';
import type { GraphService } from '../src/modules/investigations/graph.service';

const user = { id: 'alice', role: Role.ANALYST } as SessionUser;

test('повторная привязка без тегов не очищает существующие теги', async () => {
  let update: { tags?: string[] } | undefined;
  const prisma = {
    entity: { upsert: async () => ({ id: 'entity', kind: 'IP', value: '1.1.1.1' }) },
    investigationEntity: { upsert: async (args: { update: { tags?: string[] } }) => { update = args.update; return {}; } },
    activityLog: { create: async () => ({}) },
  };
  const access = { canAccessInvestigation: async () => true };
  const service = new InvestigationsService(prisma as unknown as PrismaService, access as unknown as AccessControlService, {} as ProvidersService, {} as ProviderRegistry, {} as GraphService);
  await service.attachEntity('board', { kind: 'IP', value: '1.1.1.1' }, user);
  assert.equal(update?.tags, undefined);
});

test('отказ в доступе к делу не изменяет сущность', async () => {
  let changed = false;
  const prisma = {
    entity: { findUnique: async () => ({ id: 'entity', kind: 'IP', value: '1.1.1.1' }), update: async () => { changed = true; } },
  };
  const access = { canAccessEntity: async () => true, canAccessInvestigation: async () => false };
  const service = new EntitiesService(prisma as unknown as PrismaService, access as unknown as AccessControlService);
  await assert.rejects(() => service.update('entity', { value: '2.2.2.2', notes: 'note', investigationId: 'other' }, user), /Access denied/);
  assert.equal(changed, false);
});

test('аналитик не меняет общую сущность другого владельца', async () => {
  const prisma = {
    entity: { findUnique: async () => ({ id: 'entity', kind: 'IP', value: '1.1.1.1' }) },
    investigationEntity: { count: async () => 1 },
  };
  const access = { canAccessEntity: async () => true };
  const service = new EntitiesService(prisma as unknown as PrismaService, access as unknown as AccessControlService);
  await assert.rejects(() => service.update('entity', { value: '2.2.2.2' }, user), /another investigation/);
});
