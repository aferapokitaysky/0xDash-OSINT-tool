import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
require('ts-node').register({ project: fileURLToPath(new URL('../../../tsconfig.json', import.meta.url)) });
const { priceCoin, historicalPrice } = require('./crypto-price.ts');

test('выбирает актив по сети и валидному адресу контракта', () => {
  assert.equal(priceCoin('BTC', 'native', {}), 'coingecko:bitcoin');
  assert.equal(priceCoin('ETH', 'token', { token: { address_hash: '0x0000000000000000000000000000000000000001' } }), 'ethereum:0x0000000000000000000000000000000000000001');
  assert.equal(priceCoin('ETH', 'token', { token: { address_hash: 'https://example.test/' } }), null);
  assert.equal(priceCoin('SOL', 'token', {}), null);
});

test('возвращает цену и время котировки без подмены отсутствующих данных', async (t) => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => new Response(JSON.stringify({ coins: { 'coingecko:bitcoin': { price: 35625, timestamp: 1700000098, symbol: 'BTC', confidence: 0.99 } } }));
  const value = await historicalPrice('BTC', 'native', {}, new Date(1700000000000));
  assert.equal(value.usd, 35625);
  assert.equal(value.timestamp, 1700000098);
  assert.equal(value.source, 'DeFiLlama');
  globalThis.fetch = async () => new Response(JSON.stringify({ coins: {} }));
  assert.equal(await historicalPrice('BTC', 'native', {}, new Date(1700000000000)), null);
});
