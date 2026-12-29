import test from 'node:test';
import assert from 'node:assert/strict';
import { formatAtomicAmount, walletMonitorStatus, walletRecordSummary } from './wallet-history-display.ts';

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

test('Bitcoin показывает точное изменение баланса адреса с учётом сдачи', () => {
  const record = { id: 'btc-1', source: 'native', occurredAt: '2024-01-01T00:00:00Z', data: {
    txid: 'hash', vin: [{ prevout: { scriptpubkey_address: 'wallet', value: 100000000 } }],
    vout: [{ scriptpubkey_address: 'other', value: 40000000 }, { scriptpubkey_address: 'wallet', value: 59999000 }],
  } };
  assert.equal(walletRecordSummary(record, 'BTC', 'wallet').amount, '−0.40001 BTC');
  assert.equal(walletRecordSummary(record, 'BTC', 'other').amount, '+0.4 BTC');
  assert.equal(walletRecordSummary(record, 'LTC', 'wallet').amount, '−0.40001 LTC');
  assert.equal(walletRecordSummary({ ...record, data: { ...record.data, vin: [{}] } }, 'BTC', 'wallet').amount, undefined);
});

test('TRON показывает адреса и сумму обычного перевода TRX', () => {
  const record = { id: 'trx-1', source: 'native', occurredAt: '2024-01-01T00:00:00Z', data: {
    txID: 'hash', raw_data: { contract: [{ type: 'TransferContract', parameter: { value: { owner_address: 'sender', to_address: 'recipient', amount: 1250000 } } }] },
  } };
  const summary = walletRecordSummary(record, 'TRX');
  assert.equal(summary.amount, '1.25 TRX');
  assert.equal(summary.from, 'sender');
  assert.equal(summary.to, 'recipient');
});

test('Dash показывает изменение баланса по входам и выходам Blockbook', () => {
  const record = { id: 'dash-1', source: 'native', occurredAt: '2024-01-01T00:00:00Z', data: {
    txid: 'hash', vin: [{ addresses: ['wallet'], value: '100000000' }],
    vout: [{ addresses: ['wallet'], value: '59999000' }, { addresses: ['recipient'], value: '40000000' }],
  } };
  assert.equal(walletRecordSummary(record, 'DASH', 'wallet').amount, '−0.40001 DASH');
  assert.equal(walletRecordSummary(record, 'DASH', 'recipient').amount, '+0.4 DASH');
  assert.equal(walletRecordSummary(record, 'DOGE', 'recipient').amount, '+0.4 DOGE');
  assert.equal(walletRecordSummary(record, 'BCH', 'recipient').amount, '+0.4 BCH');
  const ambiguous = { ...record, data: { ...record.data, vout: [{ addresses: ['wallet', 'other'], value: '1' }] } };
  assert.equal(walletRecordSummary(ambiguous, 'DASH', 'wallet').amount, undefined);
});

test('указывает нативный ETH для L2 и не угадывает точность токена', () => {
  const native = { id: 'eth-1', source: 'native', occurredAt: '2024-01-01T00:00:00Z', data: { value: '1000000000000000000' } };
  assert.equal(walletRecordSummary(native, 'ARB').amount, '1 ETH');
  const token = { ...native, source: 'token', data: { value: '100', token: { symbol: 'TOKEN' } } };
  assert.equal(walletRecordSummary(token, 'ETH').amount, undefined);
});

test('Solana показывает подпись транзакции', () => {
  const record = { id: 'sol-1', source: 'native', occurredAt: '2024-01-01T00:00:00Z', data: { transaction: { signatures: ['signature'] } } };
  assert.equal(walletRecordSummary(record, 'SOL').hash, 'signature');
});

test('внутренний вызов показывает сумму в нативной валюте и ошибку исполнения', () => {
  const record = { id: 'call-1', source: 'internal', occurredAt: '2024-01-01T00:00:00Z', data: { transaction_hash: 'hash', value: '1000000000000000000', success: false } };
  const summary = walletRecordSummary(record, 'BASE');
  assert.equal(summary.amount, '1 ETH');
  assert.match(summary.label, /ошибка выполнения/);
});

test('история ERC-1155 показывает идентификатор и количество', () => {
  const record = { id: 'nft-1', source: 'multiToken', occurredAt: '2024-01-01T00:00:00Z', data: { hash: 'hash', tokenID: '42', tokenValue: '3' } };
  const summary = walletRecordSummary(record, 'ETH');
  assert.equal(summary.label, 'ERC-1155 · ID 42');
  assert.equal(summary.amount, 'Количество: 3');
});

test('отображает текущую проверку и ошибку источника после первичной загрузки', () => {
  const monitor = { active: true, status: 'SYNCING', backfillDone: true, error: null };
  assert.match(walletMonitorStatus(monitor), /продолжается/);
  assert.match(walletMonitorStatus({ ...monitor, status: 'ERROR', error: 'HTTP 429' }), /HTTP 429/);
  assert.match(walletMonitorStatus({ ...monitor, active: false }), /остановлен/);
});
