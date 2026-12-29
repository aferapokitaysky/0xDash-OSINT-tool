import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { Job, Queue } from 'bullmq';
import type { PrismaService } from '../src/modules/prisma/prisma.service';
import { WalletMonitorProcessor } from '../src/modules/wallet-monitor/wallet-monitor.processor';
import type { EventsGateway } from '../src/modules/events/events.gateway';
import type { AccessControlService } from '../src/common/access-control.service';

function harness() {
  const monitor = { id: 'm1', investigationId: 'i1', entityId: 'e1', ownerId: 'u1', active: true, chain: 'TRX', address: 'TAddress', scanUntil: null as Date | null, scanSince: null as Date | null, lastCheckedAt: null as Date | null, backfillDone: false, cursor: null as string | null, stream: 'native', status: 'PENDING', error: null as string | null };
  const saved = new Map<string, unknown>();
  const alerts: unknown[] = [];
  const prisma = {
    walletMonitor: {
      findUnique: async () => ({ ...monitor }),
      update: async ({ data }: { data: object }) => Object.assign(monitor, data),
      updateMany: async ({ data }: { data: object }) => { if (monitor.active) Object.assign(monitor, data); return { count: 1 }; },
    },
    user: { findUnique: async () => ({ id: 'u1', email: 'test@example.invalid', displayName: 'Test', isActive: true, role: 'ANALYST', twoFactorEnabled: false }) },
    investigation: { findUnique: async () => ({ ownerId: 'u1' }) },
    investigationEntity: { findUnique: async () => ({ id: 'link' }) },
    walletTransfer: { createMany: async ({ data }: { data: Array<{ source: string; externalId: string }> }) => { let count = 0; for (const record of data) { const key = `${record.source}:${record.externalId}`; if (!saved.has(key)) { saved.set(key, record); count++; } } return { count }; } },
    alert: { create: async (args: unknown) => { alerts.push(args); return { id: 'a1', title: 'alert' }; } },
    $transaction: async (fn: (tx: unknown) => Promise<void>) => fn(prisma),
  };
  const access = { canAccessInvestigation: async () => true } as unknown as AccessControlService;
  const worker = new WalletMonitorProcessor(prisma as unknown as PrismaService, access, {} as Queue, {} as EventsGateway);
  const job = { name: 'sync', data: { monitorId: 'm1' } } as Job<{ monitorId?: string }>;
  return { worker, job, monitor, saved, alerts };
}

test('очередь сохраняет страницы обеих категорий и завершает первичную загрузку', async () => {
  const { worker, job, monitor, saved } = harness();
  const previous = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request) => {
    const isToken = String(url).includes('/trc20');
    const record = isToken ? { transaction_id: 'token1', block_timestamp: 1700000000000 } : { txID: 'tx1', block_timestamp: 1700000000000 };
    return new Response(JSON.stringify({ data: [record] }), { status: 200 });
  }) as typeof fetch;
  try {
    await worker.process(job);
    assert.equal(saved.size, 2);
    assert.equal(monitor.backfillDone, true);
    assert.equal(monitor.status, 'ACTIVE');
    assert.ok(monitor.lastCheckedAt);
  } finally { globalThis.fetch = previous; }
});

test('повторная загрузка не создаёт повторное уведомление', async () => {
  const { worker, job, monitor, saved, alerts } = harness();
  monitor.backfillDone = true;
  const previous = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request) => {
    const isToken = String(url).includes('/trc20');
    return new Response(JSON.stringify({ data: [isToken ? { transaction_id: 'token1', block_timestamp: 1700000000000 } : { txID: 'tx1', block_timestamp: 1700000000000 }] }));
  }) as typeof fetch;
  try {
    await worker.process(job);
    assert.equal(saved.size, 2);
    assert.equal(alerts.length, 2);
    await worker.process(job);
    assert.equal(alerts.length, 2);
  } finally { globalThis.fetch = previous; }
});

test('ошибка источника сохраняет границу загрузки и показывает ошибку', async () => {
  const { worker, job, monitor } = harness();
  const previous = globalThis.fetch;
  globalThis.fetch = (async () => new Response('', { status: 503 })) as typeof fetch;
  try {
    await assert.rejects(worker.process(job), /503/);
    assert.equal(monitor.status, 'ERROR');
    assert.equal(monitor.backfillDone, false);
    assert.ok(monitor.scanUntil);
    assert.equal(monitor.cursor, null);
  } finally { globalThis.fetch = previous; }
});
