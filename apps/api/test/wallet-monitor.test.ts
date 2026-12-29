import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { Job, Queue } from 'bullmq';
import type { PrismaService } from '../src/modules/prisma/prisma.service';
import { WalletMonitorProcessor } from '../src/modules/wallet-monitor/wallet-monitor.processor';
import type { EventsGateway } from '../src/modules/events/events.gateway';
import type { AccessControlService } from '../src/common/access-control.service';

function harness() {
  const monitor = { id: 'm1', investigationId: 'i1', entityId: 'e1', ownerId: 'u1', active: true, chain: 'TRX', historyProvider: 'default', address: 'TAddress', scanUntil: null as Date | null, scanSince: null as Date | null, lastCheckedAt: null as Date | null, backfillDone: false, cursor: null as string | null, stream: 'native', status: 'PENDING', error: null as string | null };
  const saved = new Map<string, unknown>();
  const alerts: unknown[] = [];
  const queued: Array<{ name: string; data: unknown; options: { jobId: string; delay: number } }> = [];
  const prisma = {
    walletMonitor: {
      findUnique: async () => ({ ...monitor }),
      update: async ({ data }: { data: object }) => Object.assign(monitor, data),
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: object }) => {
        const matches = Object.entries(where).every(([key, value]) => {
          const actual = monitor[key as keyof typeof monitor];
          return value instanceof Date && actual instanceof Date ? value.getTime() === actual.getTime() : actual === value;
        });
        if (matches) Object.assign(monitor, data);
        return { count: matches ? 1 : 0 };
      },
    },
    user: { findUnique: async () => ({ id: 'u1', email: 'test@example.invalid', displayName: 'Test', isActive: true, role: 'ANALYST', twoFactorEnabled: false }) },
    investigation: { findUnique: async () => ({ ownerId: 'u1' }) },
    investigationEntity: { findUnique: async () => ({ id: 'link' }) },
    walletTransfer: { createMany: async ({ data }: { data: Array<{ source: string; externalId: string }> }) => { let count = 0; for (const record of data) { const key = `${record.source}:${record.externalId}`; if (!saved.has(key)) { saved.set(key, record); count++; } } return { count }; } },
    alert: { create: async (args: unknown) => { alerts.push(args); return { id: 'a1', title: 'alert' }; } },
    $transaction: async (fn: (tx: unknown) => Promise<void>) => fn(prisma),
  };
  const access = { canAccessInvestigation: async () => true } as unknown as AccessControlService;
  const queue = { add: async (name: string, data: unknown, options: { jobId: string; delay: number }) => { queued.push({ name, data, options }); } };
  const worker = new WalletMonitorProcessor(prisma as unknown as PrismaService, access, queue as unknown as Queue, {} as EventsGateway);
  const job = { name: 'sync', data: { monitorId: 'm1' } } as Job<{ monitorId?: string }>;
  return { worker, job, monitor, saved, alerts, queued };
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

test('EVM загружает внутренние вызовы после транзакций и событий токенов', async () => {
  const { worker, job, monitor, saved } = harness();
  monitor.chain = 'ETH';
  const previous = globalThis.fetch;
  const paths: string[] = [];
  globalThis.fetch = (async (url: string | URL | Request) => {
    const path = new URL(String(url)).pathname;
    paths.push(path);
    const common = { timestamp: '2024-01-01T00:00:00Z' };
    const record = path.endsWith('/internal-transactions') ? { ...common, transaction_hash: 'hash', index: 1 }
      : path.endsWith('/token-transfers') ? { ...common, transaction_hash: 'hash', log_index: 2 }
      : { ...common, hash: 'hash' };
    return new Response(JSON.stringify({ items: [record] }));
  }) as typeof fetch;
  try {
    await worker.process(job);
    assert.equal(saved.size, 3);
    assert.equal(monitor.backfillDone, true);
    assert.ok(paths[2].endsWith('/internal-transactions'));
  } finally { globalThis.fetch = previous; }
});

test('Ethereum Routescan загружает все пять типов истории', async () => {
  const { worker, job, monitor, saved } = harness();
  monitor.chain = 'ETH';
  monitor.historyProvider = 'routescan';
  const previous = globalThis.fetch;
  const actions: string[] = [];
  globalThis.fetch = (async (url: string | URL | Request) => {
    const action = new URL(String(url)).searchParams.get('action') ?? '';
    actions.push(action);
    return new Response(JSON.stringify({ status: '1', result: [{ hash: `hash-${action}`, timeStamp: '1700000000', traceId: '1', tokenID: '10' }] }));
  }) as typeof fetch;
  try {
    await worker.process(job);
    assert.deepEqual(actions, ['txlist', 'tokentx', 'tokennfttx', 'token1155tx', 'txlistinternal']);
    assert.equal(saved.size, 5);
    assert.equal(monitor.backfillDone, true);
  } finally { globalThis.fetch = previous; }
});

test('Litecoin сохраняет транзакции и завершает первичную загрузку', async () => {
  const { worker, job, monitor, saved } = harness();
  monitor.chain = 'LTC';
  monitor.address = 'ltc1qaddress';
  const previous = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request) => {
    assert.match(String(url), /^https:\/\/litecoinspace\.org\//);
    return new Response(JSON.stringify([{ txid: 'ltc-transaction', status: { confirmed: true, block_time: 1700000000 } }]));
  }) as typeof fetch;
  try {
    await worker.process(job);
    assert.equal(saved.size, 1);
    assert.equal(monitor.backfillDone, true);
  } finally { globalThis.fetch = previous; }
});

test('Dash сохраняет транзакции через Blockbook', async () => {
  const { worker, job, monitor, saved } = harness();
  monitor.chain = 'DASH';
  const previous = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request) => {
    const path = new URL(String(url)).pathname;
    return new Response(JSON.stringify(path === '/api/v2' ? { blockbook: { coin: 'Dash', inSync: true, bestHeight: 500 } }
      : { page: 1, totalPages: 1, txs: 1, transactions: [{ txid: 'dash-tx', blockHeight: 400, blockTime: 1700000000, confirmations: 3 }] }));
  }) as typeof fetch;
  try {
    await worker.process(job);
    assert.equal(saved.size, 1);
    assert.equal(monitor.backfillDone, true);
  } finally { globalThis.fetch = previous; }
});

test('DOGE и BCH сохраняют историю своих сетей через Blockbook', async () => {
  const previous = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request) => {
    const parsed = new URL(String(url));
    const coin = parsed.hostname.includes('.doge.') ? 'Dogecoin' : 'Bcash';
    return new Response(JSON.stringify(parsed.pathname === '/api/v2' ? { blockbook: { coin, inSync: true, bestHeight: 500 } }
      : { page: 1, totalPages: 1, txs: 1, transactions: [{ txid: 'tx', blockHeight: 400, blockTime: 1700000000, confirmations: 3 }] }));
  }) as typeof fetch;
  try {
    for (const chain of ['DOGE', 'BCH']) {
      const { worker, job, monitor, saved } = harness();
      monitor.chain = chain;
      await worker.process(job);
      assert.equal(saved.size, 1);
      assert.equal(monitor.backfillDone, true);
    }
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

test('ответ старого запроса не сохраняется после остановки и повторного запуска', async () => {
  const { worker, job, monitor, saved, alerts } = harness();
  const previous = globalThis.fetch;
  globalThis.fetch = (async () => {
    monitor.active = false;
    monitor.status = 'PAUSED';
    monitor.active = true;
    monitor.status = 'PENDING';
    return new Response(JSON.stringify({ data: [{ txID: 'old', block_timestamp: 1700000000000 }] }));
  }) as typeof fetch;
  try {
    await worker.process(job);
    assert.equal(saved.size, 0);
    assert.equal(alerts.length, 0);
    assert.equal(monitor.status, 'PENDING');
  } finally { globalThis.fetch = previous; }
});

test('ошибка старого запроса не перезаписывает состояние повторного запуска', async () => {
  const { worker, job, monitor } = harness();
  const previous = globalThis.fetch;
  globalThis.fetch = (async () => {
    monitor.active = false;
    monitor.status = 'PAUSED';
    monitor.active = true;
    monitor.status = 'PENDING';
    return new Response('', { status: 503 });
  }) as typeof fetch;
  try {
    await assert.rejects(worker.process(job), /503/);
    assert.equal(monitor.status, 'PENDING');
    assert.equal(monitor.error, null);
  } finally { globalThis.fetch = previous; }
});

test('первичная загрузка сохраняет курсор после пяти страниц и продолжает со следующей', async () => {
  const { worker, job, monitor, saved, queued } = harness();
  const previous = globalThis.fetch;
  let count = 0;
  globalThis.fetch = (async (url: string | URL | Request) => {
    count++;
    const record = String(url).includes('/trc20')
      ? { transaction_id: `tx${count}`, block_timestamp: 1700000000000 }
      : { txID: `tx${count}`, block_timestamp: 1700000000000 };
    return new Response(JSON.stringify({ data: [record], meta: count <= 5 ? { fingerprint: `cursor${count}` } : {} }));
  }) as typeof fetch;
  try {
    await worker.process(job);
    assert.equal(count, 5);
    assert.equal(monitor.cursor, 'cursor5');
    assert.equal(monitor.backfillDone, false);
    assert.equal(saved.size, 5);
    assert.equal(queued.length, 1);
    assert.equal(queued[0].options.jobId, 'wallet-cont-a-m1');
    assert.equal(queued[0].options.delay, 5000);
    await worker.process(job);
    assert.equal(count, 7);
    assert.equal(monitor.backfillDone, true);
    assert.equal(saved.size, 7);
    assert.equal(queued.length, 1);
  } finally { globalThis.fetch = previous; }
});

test('продолжения чередуют два постоянных идентификатора задания', async () => {
  const { worker, job, queued } = harness();
  const previous = globalThis.fetch;
  let count = 0;
  globalThis.fetch = (async () => new Response(JSON.stringify({ data: [{ txID: `tx${++count}`, block_timestamp: 1700000000000 }], meta: { fingerprint: `cursor${count}` } }))) as typeof fetch;
  try {
    await worker.process({ ...job, id: 'wallet-cont-a-m1' } as Job<{ monitorId?: string }>);
    await worker.process({ ...job, id: 'wallet-cont-b-m1' } as Job<{ monitorId?: string }>);
    assert.deepEqual(queued.map((entry) => entry.options.jobId), ['wallet-cont-b-m1', 'wallet-cont-a-m1']);
  } finally { globalThis.fetch = previous; }
});
