import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
require('ts-node').register({ project: fileURLToPath(new URL('../../../tsconfig.json', import.meta.url)) });
const { fetchBitcoinPage } = require('./bitcoin-history.ts');
const { fetchEvmPage } = require('./evm-history.ts');
const { fetchRoutescanEthereumPage } = require('./routescan-ethereum-history.ts');
const { fetchBlockbookPage } = require('./blockbook-history.ts');
const fetchDashPage = (...args) => fetchBlockbookPage('DASH', ...args);

test('Bitcoin: страницы сохраняют txid и время блока', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => new Response(JSON.stringify([{ txid: 'abc', status: { confirmed: true, block_time: 1700000000 }, vin: [], vout: [] }]));
  const result = await fetchBitcoinPage('address', null, null, new Date(1700000010000));
  assert.equal(result.records[0].externalId, 'abc');
  assert.equal(result.nextCursor, null);
});

test('Litecoin: история и курсор запрашиваются у Litecoin Space', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  let requested;
  globalThis.fetch = async (url) => {
    requested = String(url);
    return new Response(JSON.stringify(Array.from({ length: 25 }, (_, i) => ({ txid: `ltc${i}`, status: { confirmed: true, block_time: 1700000000 } }))));
  };
  const result = await fetchBitcoinPage('ltc-address', 'previous', null, new Date('2025-01-01'), 'LTC');
  assert.match(requested, /^https:\/\/litecoinspace\.org\/api\/address\/ltc-address\/txs\/chain\/previous$/);
  assert.equal(result.records.length, 25);
  assert.equal(result.nextCursor, 'ltc24');
});

test('Litecoin: ошибка источника не считается завершённой загрузкой', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => new Response('', { status: 503 });
  await assert.rejects(fetchBitcoinPage('ltc-address', null, null, new Date(), 'LTC'), /Litecoin Space HTTP 503/);
});

test('Dash: пагинация фиксирует высоту и не теряет отдельные транзакции', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  const calls = [];
  globalThis.fetch = async (url) => {
    const parsed = new URL(String(url));
    calls.push(parsed);
    if (parsed.pathname === '/api/v2') return new Response(JSON.stringify({ blockbook: { coin: 'Dash', inSync: true, bestHeight: 500 } }));
    const page = Number(parsed.searchParams.get('page'));
    const count = page === 1 ? 10 : 1;
    return new Response(JSON.stringify({ page, totalPages: -1, txs: 11, transactions: Array.from({ length: count }, (_, i) => ({ txid: `${page}-${i}`, blockHeight: 400, blockTime: 1700000000, confirmations: 3 })) }));
  };
  const first = await fetchDashPage('Xaddress', null, null, new Date('2025-01-01'));
  const second = await fetchDashPage('Xaddress', first.nextCursor, null, new Date('2025-01-01'));
  assert.equal(first.records.length, 10);
  assert.equal(second.records.length, 1);
  assert.equal(second.nextCursor, null);
  assert.equal(calls[1].searchParams.get('to'), '500');
  assert.equal(calls[2].searchParams.get('to'), '500');
  assert.equal(calls[2].searchParams.get('page'), '2');
});

test('Dash: пустая отфильтрованная история и несинхронизированный источник различаются', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  let inSync = true;
  globalThis.fetch = async (url) => new Response(JSON.stringify(new URL(String(url)).pathname === '/api/v2'
    ? { blockbook: { coin: 'Dash', inSync, bestHeight: 500 } }
    : { page: 1, totalPages: 1, txs: 10 }));
  assert.deepEqual((await fetchDashPage('Xaddress', null, null, new Date())).records, []);
  inSync = false;
  await assert.rejects(fetchDashPage('Xaddress', null, null, new Date()), /не синхронизирован/);
});

test('Dash: повтор последней полной страницы завершает пагинацию', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => new Response(JSON.stringify({ page: 1, totalPages: -1, txs: 10,
    transactions: Array.from({ length: 10 }, (_, i) => ({ txid: `tx-${i}`, blockHeight: 400, blockTime: 1700000000, confirmations: 3 })) }));
  const result = await fetchDashPage('Xaddress', JSON.stringify({ page: 2, height: 500, lastId: 'tx-9' }), null, new Date());
  assert.deepEqual(result, { records: [], nextCursor: null });
  await assert.rejects(fetchDashPage('Xaddress', JSON.stringify({ page: 2, height: 500, lastId: 'other' }), null, new Date()), /неожиданную страницу/);
});

test('DOGE и BCH: выбирается соответствующий индексатор и проверяется сеть', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  const seen = [];
  globalThis.fetch = async (url) => {
    const parsed = new URL(String(url));
    seen.push(parsed);
    return new Response(JSON.stringify(parsed.pathname === '/api/v2'
      ? { blockbook: { coin: parsed.hostname.includes('.doge.') ? 'Dogecoin' : 'Bcash', inSync: true, bestHeight: 500 } }
      : { page: 1, totalPages: 1, txs: 1, transactions: [{ txid: 'test', confirmations: 1, blockHeight: 400, blockTime: 1700000000 }] }));
  };
  assert.equal((await fetchBlockbookPage('DOGE', 'Daddress', null, null, new Date('2025-01-01'))).records.length, 1);
  assert.equal((await fetchBlockbookPage('BCH', 'bitcoincash:qaddress', null, null, new Date('2025-01-01'))).records.length, 1);
  assert.equal(seen[0].hostname, 'blockbook.doge.zelcore.io');
  assert.equal(seen[2].hostname, 'blockbook.bch.zelcore.io');
  assert.match(seen[3].pathname, /bitcoincash%3Aqaddress/i);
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

test('EVM: внутренние вызовы одной транзакции сохраняются по отдельным индексам', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  let requestedUrl;
  globalThis.fetch = async (url) => {
    requestedUrl = String(url);
    return new Response(JSON.stringify({ items: [
      { transaction_hash: '0xabc', index: 0, timestamp: '2024-01-01T00:00:00Z', value: '0', success: false },
      { transaction_hash: '0xabc', index: 1, timestamp: '2024-01-01T00:00:00Z', value: '100', success: true },
    ], next_page_params: { block_number: 99, transaction_index: 1, index: 1 } }));
  };
  const result = await fetchEvmPage('ETH', '0x123', 'internal', null, null, new Date('2025-01-01'));
  assert.match(requestedUrl, /\/internal-transactions$/);
  assert.deepEqual(result.records.map((record) => record.externalId), ['0xabc:0', '0xabc:1']);
  assert.equal(result.records[0].data.success, false);
  assert.equal(JSON.parse(result.nextCursor).index, 1);
});

test('EVM: внутренний вызов без индекса не принимается как полный результат', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => new Response(JSON.stringify({ items: [{ transaction_hash: '0xabc', timestamp: '2024-01-01T00:00:00Z' }] }));
  await assert.rejects(fetchEvmPage('ETH', '0x123', 'internal', null, null, new Date('2025-01-01')), /индекс/);
});

test('Routescan Ethereum: NFT и внутренние вызовы имеют стабильные идентификаторы', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  let query;
  globalThis.fetch = async (url) => {
    query = new URL(String(url)).searchParams;
    return new Response(JSON.stringify({ status: '1', result: [{ hash: 'hash', timeStamp: '1700000000', traceId: '0_1', tokenID: '42', tokenValue: '2' }] }));
  };
  const internal = await fetchRoutescanEthereumPage('wallet', 'internal', null, null, new Date('2025-01-01'));
  assert.equal(query.get('action'), 'txlistinternal');
  assert.equal(internal.records[0].externalId, 'hash:0_1');
  const nft = await fetchRoutescanEthereumPage('wallet', 'multiToken', null, null, new Date('2025-01-01'));
  assert.equal(query.get('action'), 'token1155tx');
  assert.equal(nft.records[0].data.tokenID, '42');
});

test('Routescan Ethereum: ошибки источника не считаются пустой историей', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => new Response(JSON.stringify({ status: '0', message: 'rate limit', result: null }));
  await assert.rejects(fetchRoutescanEthereumPage('wallet', 'native', null, null, new Date()), /rate limit/);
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

test('BNB: без ключа задача возвращает понятную ошибку', async () => {
  const { fetchExplorerPage } = require('./avalanche-history.ts');
  const original = process.env.ETHERSCAN_API_KEY;
  delete process.env.ETHERSCAN_API_KEY;
  try {
    await assert.rejects(fetchExplorerPage('BNB', '0x123', 'native', null, null, new Date()), /ETHERSCAN_API_KEY/);
  } finally {
    if (original !== undefined) process.env.ETHERSCAN_API_KEY = original;
  }
});

test('BNB: запрашивает историю через Etherscan V2 с цепочкой 56', async (t) => {
  const { fetchExplorerPage } = require('./avalanche-history.ts');
  const originalKey = process.env.ETHERSCAN_API_KEY;
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; if (originalKey === undefined) delete process.env.ETHERSCAN_API_KEY; else process.env.ETHERSCAN_API_KEY = originalKey; });
  process.env.ETHERSCAN_API_KEY = 'test-key';
  let requestUrl;
  globalThis.fetch = async (url) => { requestUrl = new URL(String(url)); return new Response(JSON.stringify({ status: '1', result: [] })); };
  await fetchExplorerPage('BNB', '0x123', 'token', null, null, new Date());
  assert.equal(requestUrl.searchParams.get('chainid'), '56');
  assert.equal(requestUrl.searchParams.get('action'), 'tokentx');
});

test('Helius: включает связанные токен-счета и сохраняет курсор', async (t) => {
  const { fetchHeliusPage } = require('./helius-history.ts');
  const original = process.env.HELIUS_API_KEY;
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; if (original === undefined) delete process.env.HELIUS_API_KEY; else process.env.HELIUS_API_KEY = original; });
  process.env.HELIUS_API_KEY = 'test';
  let body;
  globalThis.fetch = async (_url, init) => { body = JSON.parse(init.body); return new Response(JSON.stringify({ result: { data: [{ blockTime: 1700000000, transaction: { signatures: ['signature1'] }, meta: {} }], paginationToken: '100:5' } })); };
  const page = await fetchHeliusPage('wallet', null, null, new Date(1700000100000));
  assert.equal(body.params[1].filters.tokenAccounts, 'all');
  assert.equal(page.records[0].externalId, 'signature1');
  assert.equal(page.nextCursor, 'helius:100:5');
});

test('Helius: отсутствие ключа не приводит к подмене источника посреди загрузки', async (t) => {
  const { fetchHeliusPage } = require('./helius-history.ts');
  const original = process.env.HELIUS_API_KEY;
  t.after(() => { if (original === undefined) delete process.env.HELIUS_API_KEY; else process.env.HELIUS_API_KEY = original; });
  delete process.env.HELIUS_API_KEY;
  await assert.rejects(fetchHeliusPage('wallet', 'helius:100:5', null, new Date()), /HELIUS_API_KEY/);
});

test('Bitcoin: одна старая метка времени не обрывает страницу с более новыми блоками', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  const records = Array.from({ length: 25 }, (_, index) => ({ txid: `tx${index}`, status: { confirmed: true, block_time: index === 0 ? 1699999900 : 1700000100 } }));
  globalThis.fetch = async () => new Response(JSON.stringify(records));
  const result = await fetchBitcoinPage('address', null, new Date(1700000000000), new Date(1700000200000));
  assert.equal(result.records.length, 24);
  assert.equal(result.nextCursor, 'tx24');
});

test('EVM: смешанная по времени страница не прерывает пагинацию', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => new Response(JSON.stringify({ items: [
    { hash: 'older', timestamp: '2023-01-01T00:00:00Z' },
    { hash: 'newer', timestamp: '2025-01-01T00:00:00Z' },
  ], next_page_params: { block_number: 42 } }));
  const page = await fetchEvmPage('ETH', '0x123', 'native', null, new Date('2024-01-01'), new Date('2026-01-01'));
  assert.equal(page.records.length, 1);
  assert.deepEqual(JSON.parse(page.nextCursor), { block_number: 42 });
});
