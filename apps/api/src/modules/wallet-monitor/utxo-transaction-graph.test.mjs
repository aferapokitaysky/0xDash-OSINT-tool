import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
require('ts-node').register({ project: fileURLToPath(new URL('../../../tsconfig.json', import.meta.url)) });
const { parseUtxoTransactionGraph } = require('./utxo-transaction-graph.ts');

const txid = 'a'.repeat(64);
const wallet = 'ltc1qaw7zg4r4qllgt7734s58vz7s9qnwq3met8fe52';
const sender = 'ltc1qg49udxh93de6exmhdpd9s96neq9j9d3sg69050';

test('UTXO: входы и выходы связаны с транзакцией без предположений о прямых переводах', () => {
  const data = { txid, vin: [{ prevout: { scriptpubkey_address: sender, value: 100000000 } }],
    vout: [{ scriptpubkey_address: wallet, value: 99999999 }] };
  const graph = parseUtxoTransactionGraph('LTC', data, wallet);
  assert.deepEqual(graph.edges.find((edge) => edge.direction === 'input'), { address: sender, direction: 'input', index: 0, amount: '1' });
  assert.deepEqual(graph.edges.find((edge) => edge.direction === 'output'), { address: wallet, direction: 'output', index: 0, amount: '0.99999999' });
  assert.equal(graph.omitted, 0);
});

test('Dash: неоднозначные адреса и ограничение числа связей отражаются в результате', () => {
  const address = 'XsqXaq6gAmYibk9CwayMMNsdeiQ9s4vw3c';
  const data = { txid, vin: [{ addresses: [address], value: '1' }, { addresses: [address, sender], value: '1' }],
    vout: Array.from({ length: 50 }, (_, index) => ({ addresses: [sender], value: String(index) })) };
  const graph = parseUtxoTransactionGraph('DASH', data, address);
  assert.equal(graph.edges.length, 40);
  assert.equal(graph.omitted, 12);
  assert.equal(graph.edges[0].address, address);
});

test('UTXO: не наносит данные без адреса отслеживаемого кошелька', () => {
  const data = { txid, vin: [], vout: [{ scriptpubkey_address: sender, value: 1 }] };
  assert.throws(() => parseUtxoTransactionGraph('LTC', data, wallet), /отсутствует адрес/);
  assert.throws(() => parseUtxoTransactionGraph('LTC', { ...data, txid: 'bad' }, wallet), /входы и выходы/);
});

test('BCH: сохраняет полный CashAddr для входов и выходов', () => {
  const bch = 'bitcoincash:qrdc0my2swuvz2jjq5fyfp0hgzhfhgy0s5esxhldp3';
  const data = { txid, vin: [{ addresses: [bch], value: '100' }], vout: [{ addresses: [bch], value: '50' }] };
  const result = parseUtxoTransactionGraph('BCH', data, bch);
  assert.equal(result.edges.length, 2);
  assert.equal(result.edges[0].address, bch);
  assert.equal(result.edges[1].amount, '0.0000005');
});
