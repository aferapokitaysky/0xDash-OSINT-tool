import test from 'node:test';
import assert from 'node:assert/strict';
import { formatAtomicAmount, walletRecordSummary } from './wallet-history-display.ts';

test('точно форматирует большие значения токенов', () => {
  assert.equal(formatAtomicAmount('123456789012345678901', 18), '123.456789012345678901');
  assert.equal(formatAtomicAmount('000001', 6), '0.000001');
  assert.equal(formatAtomicAmount('12', 0), '12');
  assert.equal(formatAtomicAmount(10000000000000000000, 18), undefined);
});

test('показывает исходную сумму и адреса транзакции токена', () => {
  const result = walletRecordSummary({ id: '1', source: 'token', occurredAt: '2024-01-01T00:00:00Z', data: { transaction_id: 'tx1', from: 'from', to: 'to', value: '1250000', token_info: { symbol: 'USDT', decimals: 6 } } }, 'TRX');
  assert.equal(result.amount, '1.25 USDT');
  assert.equal(result.hash, 'tx1');
  assert.equal(result.from, 'from');
  assert.equal(result.to, 'to');
});
