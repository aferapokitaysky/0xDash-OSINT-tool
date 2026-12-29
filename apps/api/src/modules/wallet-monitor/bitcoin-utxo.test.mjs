import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
require('ts-node').register({ project: fileURLToPath(new URL('../../../tsconfig.json', import.meta.url)) });
const { fetchBitcoinUtxos } = require('./bitcoin-utxo.ts');

test('возвращает подтверждённые и неподтверждённые выходы', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => new Response(JSON.stringify([{ txid: 'a'.repeat(64), vout: 1, value: 123, status: { confirmed: false } }]));
  const result = await fetchBitcoinUtxos('address');
  assert.equal(result[0].value, 123);
  assert.equal(result[0].status.confirmed, false);
});

test('ошибку источника и некорректный ответ нельзя принять за пустой список', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => new Response('', { status: 503 });
  await assert.rejects(fetchBitcoinUtxos('address'), /503/);
  globalThis.fetch = async () => new Response('{}');
  await assert.rejects(fetchBitcoinUtxos('address'), /Некорректный/);
});
