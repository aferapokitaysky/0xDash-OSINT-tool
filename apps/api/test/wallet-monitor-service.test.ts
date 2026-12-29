import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Role, type SessionUser } from '@osint/types';
import type { Queue } from 'bullmq';
import type { PrismaService } from '../src/modules/prisma/prisma.service';
import type { AccessControlService } from '../src/common/access-control.service';
import { WalletMonitorService } from '../src/modules/wallet-monitor/wallet-monitor.service';

const user = { id: 'user', role: Role.ANALYST } as SessionUser;

test('Litecoin-монитор принимает прозрачный адрес и отклоняет MWEB', async () => {
  let address = 'ltc1qaw7zg4r4qllgt7734s58vz7s9qnwq3met8fe52';
  let queued = 0;
  const prisma = {
    investigationEntity: { findUnique: async () => ({ entity: { kind: 'CRYPTO_WALLET', value: address } }) },
    walletMonitor: { upsert: async () => ({ id: 'monitor' }) },
  };
  const service = new WalletMonitorService(prisma as unknown as PrismaService, { canAccessInvestigation: async () => true } as unknown as AccessControlService, { add: async () => { queued++; } } as unknown as Queue);
  await service.start('case', 'entity', 'LTC', user);
  assert.equal(queued, 1);
  address = 'ltcmweb1privateaddress';
  await assert.rejects(service.start('case', 'entity', 'LTC', user), /прозрачный адрес Litecoin/);
  assert.equal(queued, 1);
});

test('Dash-монитор принимает адреса X и 7, но отклоняет другие сети', async () => {
  let address = 'XsqXaq6gAmYibk9CwayMMNsdeiQ9s4vw3c';
  const prisma = {
    investigationEntity: { findUnique: async () => ({ entity: { kind: 'CRYPTO_WALLET', value: address } }) },
    walletMonitor: { upsert: async () => ({ id: 'monitor' }) },
  };
  const service = new WalletMonitorService(prisma as unknown as PrismaService, { canAccessInvestigation: async () => true } as unknown as AccessControlService, { add: async () => {} } as unknown as Queue);
  await service.start('case', 'entity', 'DASH', user);
  address = '7dZe6LvtGPd2TLPpARzThqdF4YwAZvAKDv';
  await service.start('case', 'entity', 'DASH', user);
  address = 'ltc1qaw7zg4r4qllgt7734s58vz7s9qnwq3met8fe52';
  await assert.rejects(service.start('case', 'entity', 'DASH', user), /адрес Dash/);
});

test('DOGE и BCH принимают адреса соответствующего формата', async () => {
  let address = 'D6PMktWJcKQSCFTWxq7qr6haj9KuwLFA4B';
  const prisma = {
    investigationEntity: { findUnique: async () => ({ entity: { kind: 'CRYPTO_WALLET', value: address } }) },
    walletMonitor: { upsert: async () => ({ id: 'monitor' }) },
  };
  const service = new WalletMonitorService(prisma as unknown as PrismaService, { canAccessInvestigation: async () => true } as unknown as AccessControlService, { add: async () => {} } as unknown as Queue);
  await service.start('case', 'entity', 'DOGE', user);
  address = 'bitcoincash:qrdc0my2swuvz2jjq5fyfp0hgzhfhgy0s5esxhldp3';
  await service.start('case', 'entity', 'BCH', user);
  address = 'qrdc0my2swuvz2jjq5fyfp0hgzhfhgy0s5esxhldp3';
  await assert.rejects(service.start('case', 'entity', 'BCH', user), /начиная с bitcoincash/);
});

function setup(active: boolean, state?: string, chain = 'TRX', transferCount = 0) {
  const monitor = { id: 'monitor', investigationId: 'case', active, chain, historyProvider: 'default' };
  let updated: Record<string, unknown> | undefined;
  let queued = false;
  const prisma = { walletMonitor: {
    findFirst: async () => monitor,
    updateMany: async ({ data }: { data: Record<string, unknown> }) => { updated = data; return { count: 1 }; },
    findUniqueOrThrow: async () => ({ ...monitor, ...updated }),
  }, walletTransfer: { count: async () => transferCount } };
  const queue = {
    getJob: async () => state ? { getState: async () => state, remove: async () => {} } : null,
    add: async () => { queued = true; },
  };
  const access = { canAccessInvestigation: async () => true };
  const service = new WalletMonitorService(prisma as unknown as PrismaService, access as unknown as AccessControlService, queue as unknown as Queue);
  return { service, updated: () => updated, queued: () => queued };
}

test('повторная загрузка сбрасывает курсор и сохраняет собранную историю', async () => {
  const { service, updated, queued } = setup(false);
  await service.rescan('case', 'monitor', user);
  assert.equal(updated()?.cursor, null);
  assert.equal(updated()?.backfillDone, false);
  assert.equal(updated()?.active, true);
  assert.equal(queued(), true);
});

test('повторная загрузка не пересекается с активным заданием', async () => {
  const { service, queued } = setup(false, 'active');
  await assert.rejects(service.rescan('case', 'monitor', user), /Дождитесь/);
  assert.equal(queued(), false);
});

test('активный монитор нельзя сбросить без остановки', async () => {
  const { service } = setup(true);
  await assert.rejects(service.rescan('case', 'monitor', user), /остановите/);
});

test('пустой старый ETH-монитор при повторной загрузке переключается на Routescan', async () => {
  const { service, updated } = setup(false, undefined, 'ETH');
  await service.rescan('case', 'monitor', user);
  assert.equal(updated()?.historyProvider, 'routescan');
});

test('старый ETH-монитор с данными сохраняет источник', async () => {
  const { service, updated } = setup(false, undefined, 'ETH', 1);
  await service.rescan('case', 'monitor', user);
  assert.equal(updated()?.historyProvider, undefined);
});

test('история возвращает количество только для выбранного мониторинга', async () => {
  let countedMonitor = '';
  const prisma = { walletMonitor: { findFirst: async () => ({ id: 'monitor' }) }, walletTransfer: {
    findMany: async () => [{ id: 'tx1' }],
    count: async ({ where }: { where: { monitorId: string } }) => { countedMonitor = where.monitorId; return 17; },
  } };
  const access = { canAccessInvestigation: async () => true };
  const service = new WalletMonitorService(prisma as unknown as PrismaService, access as unknown as AccessControlService, {} as Queue);
  const result = await service.history('case', 'monitor', user);
  assert.equal(countedMonitor, 'monitor');
  assert.equal(result.total, 17);
  assert.equal(result.items.length, 1);
});

test('история не читается без доступа к расследованию', async () => {
  let queried = false;
  const prisma = { walletMonitor: { findFirst: async () => { queried = true; return null; } } };
  const access = { canAccessInvestigation: async () => false };
  const service = new WalletMonitorService(prisma as unknown as PrismaService, access as unknown as AccessControlService, {} as Queue);
  await assert.rejects(service.history('another-case', 'monitor', user), /Нет доступа/);
  assert.equal(queried, false);
});

test('история отклоняет курсор другой истории', async () => {
  let queried = false;
  const prisma = { walletMonitor: { findFirst: async () => ({ id: 'monitor' }) }, walletTransfer: {
    findFirst: async ({ where }: { where: { id: string; monitorId: string } }) => { assert.equal(where.monitorId, 'monitor'); return null; },
    findMany: async () => { queried = true; return []; },
  } };
  const access = { canAccessInvestigation: async () => true };
  const service = new WalletMonitorService(prisma as unknown as PrismaService, access as unknown as AccessControlService, {} as Queue);
  await assert.rejects(service.history('case', 'monitor', user, 'foreign-cursor'), /Некорректный курсор/);
  assert.equal(queried, false);
});

test('схема UTXO создаёт связи адресов с транзакцией и повторно не дублирует их', async () => {
  const address = 'XsqXaq6gAmYibk9CwayMMNsdeiQ9s4vw3c';
  const recipient = 'XfYwAQJyf5irm5KSMrB93ApzRuNXJ8npyJ';
  const entities = new Map<string, { id: string; value: string }>();
  const relations = new Map<string, { fromId: string; toId: string; relation: string }>();
  const tx = {
    entity: { upsert: async ({ where, create }: { where: { kind_normalized: { kind: string; normalized: string } }; create: { value: string } }) => {
      const key = `${where.kind_normalized.kind}:${where.kind_normalized.normalized}`;
      if (!entities.has(key)) entities.set(key, { id: `entity-${entities.size}`, value: create.value });
      return entities.get(key);
    } },
    investigationEntity: { upsert: async () => ({}) },
    entityRelation: { upsert: async ({ create }: { create: { fromId: string; toId: string; relation: string } }) => {
      relations.set(`${create.fromId}:${create.toId}:${create.relation}`, create);
    } },
  };
  const prisma = {
    walletTransfer: { findFirst: async () => ({ monitor: { chain: 'DASH', address }, occurredAt: new Date('2024-01-01T00:00:00Z'), data: {
      txid: 'a'.repeat(64), vin: [{ addresses: [address], value: '100000000' }], vout: [{ addresses: [recipient], value: '50000000' }],
    } }) },
    $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
  };
  const service = new WalletMonitorService(prisma as unknown as PrismaService, { canAccessInvestigation: async () => true } as unknown as AccessControlService, {} as Queue);
  const first = await service.addTransactionToGraph('case', 'monitor', 'transfer', user);
  await service.addTransactionToGraph('case', 'monitor', 'transfer', user);
  assert.equal(first.edges, 2);
  assert.equal(entities.size, 3);
  assert.equal(relations.size, 2);
  const edges = [...relations.values()];
  assert.ok(edges.some((edge) => edge.toId === first.transactionEntityId && edge.relation.includes('Вход #0 · 1 DASH')));
  assert.ok(edges.some((edge) => edge.fromId === first.transactionEntityId && edge.relation.includes('Выход #0 · 0.5 DASH')));
});

test('схема транзакции не читается без доступа к расследованию', async () => {
  let queried = false;
  const prisma = { walletTransfer: { findFirst: async () => { queried = true; return null; } } };
  const service = new WalletMonitorService(prisma as unknown as PrismaService, { canAccessInvestigation: async () => false } as unknown as AccessControlService, {} as Queue);
  await assert.rejects(service.addTransactionToGraph('case', 'monitor', 'transfer', user), /Нет доступа/);
  assert.equal(queried, false);
});
