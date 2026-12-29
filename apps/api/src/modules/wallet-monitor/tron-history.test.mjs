import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
require('ts-node').register({ project: fileURLToPath(new URL('../../../tsconfig.json', import.meta.url)) });
const { fetchTronPage } = require('./tron-history.ts');

test('сохраняет курсор и исходную транзакцию', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  let requested;
  globalThis.fetch = async (url) => {
    requested = new URL(String(url));
    return new Response(JSON.stringify({ data: [{ transaction_id: 'abc', block_timestamp: 1700000000000, value: '123' }], meta: { fingerprint: 'next' } }), { status: 200 });
  };
  const result = await fetchTronPage('TTest', 'token', 'previous', new Date(1699999990000), new Date(1700000010000));
  assert.equal(requested.searchParams.get('fingerprint'), 'previous');
  assert.equal(requested.searchParams.get('min_timestamp'), '1699999990000');
  assert.equal(result.nextCursor, 'next');
  assert.equal(result.records[0].data.value, '123');
});

test('ошибка источника не выдаётся за пустую историю', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async () => new Response('', { status: 429 });
  await assert.rejects(fetchTronPage('TTest', 'native', null, null, new Date()), /429/);
});

test('невалидная транзакция останавливает страницу без потери курсора', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async () => new Response(JSON.stringify({ data: [{ block_timestamp: 1700000000000 }] }), { status: 200 });
  await assert.rejects(fetchTronPage('TTest', 'native', null, null, new Date()), /идентификатор/);
});
