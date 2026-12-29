import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
require('ts-node').register({ project: fileURLToPath(new URL('../../../tsconfig.json', import.meta.url)) });
const { fetchBitcoinPage } = require('./bitcoin-history.ts');
const { fetchEvmPage } = require('./evm-history.ts');

test('Bitcoin: страницы сохраняют txid и время блока', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => new Response(JSON.stringify([{ txid: 'abc', status: { confirmed: true, block_time: 1700000000 }, vin: [], vout: [] }]));
  const result = await fetchBitcoinPage('address', null, null, new Date(1700000010000));
  assert.equal(result.records[0].externalId, 'abc');
  assert.equal(result.nextCursor, null);
});

test('EVM: курсор следующей страницы и точное значение сохраняются', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => new Response(JSON.stringify({ items: [{ hash: 'abc', timestamp: '2024-01-01T00:00:00Z', value: '100000000000000000001' }], next_page_params: { block_number: 99 } }));
  const result = await fetchEvmPage('ETH', '0x123', 'native', null, null, new Date('2025-01-01'));
  assert.equal(result.records[0].data.value, '100000000000000000001');
  assert.deepEqual(JSON.parse(result.nextCursor), { block_number: 99 });
});

test('EVM: ошибки поставщика не считаются пустой историей', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => new Response('', { status: 503 });
  await assert.rejects(fetchEvmPage('ETH', '0x123', 'native', null, null, new Date()), /503/);
});

test('Solana: сохраняет данные и продолжает с последней подписи', async (t) => {
  const { fetchSolanaPage } = require('./solana-history.ts');
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return new Response(JSON.stringify(calls === 1
      ? { result: [{ signature: 'signature1', blockTime: 1700000000 }] }
      : [{ id: 1, result: { meta: { postTokenBalances: [{ uiTokenAmount: { amount: '100' } }] } } }]));
  };
  const result = await fetchSolanaPage('wallet', null, null, new Date(1700000010000));
  assert.equal(result.records[0].externalId, 'signature1');
  assert.equal(result.nextCursor, 'signature1');
  assert.equal(result.records[0].data.meta.postTokenBalances[0].uiTokenAmount.amount, '100');
});

test('Solana: недостаточная квота отображается ошибкой', async (t) => {
  const { fetchSolanaPage } = require('./solana-history.ts');
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  let calls = 0;
  globalThis.fetch = async () => new Response(JSON.stringify(++calls === 1 ? { result: [{ signature: 'signature1', blockTime: 1700000000 }] } : [{ id: 1, error: { code: 429 } }]));
  await assert.rejects(fetchSolanaPage('wallet', null, null, new Date()), /ограничил/);
});

test('Avalanche: сохраняет исходную точную сумму и номер следующей страницы', async (t) => {
  const { fetchAvalanchePage } = require('./avalanche-history.ts');
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => new Response(JSON.stringify({ status: '1', result: Array.from({ length: 100 }, (_, index) => ({ hash: `hash${index}`, timeStamp: '1700000000', value: '123456789012345678901' })) }));
  const result = await fetchAvalanchePage('0x123', 'native', null, null, new Date(1700000010000));
  assert.equal(result.records[0].data.value, '123456789012345678901');
  assert.equal(result.nextCursor, '2');
});

test('Avalanche: сообщение об ошибке источника не считается пустым результатом', async (t) => {
  const { fetchAvalanchePage } = require('./avalanche-history.ts');
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => new Response(JSON.stringify({ status: '0', message: 'rate limit', result: null }));
  await assert.rejects(fetchAvalanchePage('0x123', 'native', null, null, new Date()), /rate limit/);
});

test('TON: курсор содержит lt и hash последней транзакции', async (t) => {
  const { fetchTonPage } = require('./ton-history.ts');
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, result: Array.from({ length: 10 }, (_, index) => ({ transaction_id: { lt: String(100 - index), hash: `hash${index}` }, utime: 1700000000 })) }));
  const page = await fetchTonPage('address', null, null, new Date(1700000010000));
  assert.equal(page.records.length, 10);
  assert.deepEqual(JSON.parse(page.nextCursor), { lt: '91', hash: 'hash9' });
});

test('TON: ошибка архивного узла не считается пустой историей', async (t) => {
  const { fetchTonPage } = require('./ton-history.ts');
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => new Response(JSON.stringify({ ok: false, error: 'archive unavailable' }));
  await assert.rejects(fetchTonPage('address', null, null, new Date()), /archive unavailable/);
});
