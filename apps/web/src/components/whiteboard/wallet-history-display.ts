import type { WalletTransferRecord } from '@/lib/api';

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function textValue(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

export function formatAtomicAmount(value: unknown, decimals: unknown): string | undefined {
  const raw = typeof value === 'string' ? value : typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : '';
  const places = typeof decimals === 'number' ? decimals : Number(decimals);
  if (!/^\d+$/.test(raw) || !Number.isInteger(places) || places < 0 || places > 36) return undefined;
  const digits = raw.replace(/^0+(?=\d)/, '').padStart(places + 1, '0');
  if (places === 0) return digits;
  const fractional = digits.slice(-places).replace(/0+$/, '');
  return fractional ? `${digits.slice(0, -places)}.${fractional}` : digits.slice(0, -places);
}

export function walletRecordSummary(record: WalletTransferRecord, chain: string): { hash?: string; amount?: string; from?: string; to?: string; label: string } {
  const data = record.data;
  const token = objectValue(data.token_info ?? data.token);
  const hash = textValue(data.transaction_id) ?? textValue(data.txID) ?? textValue(data.txid) ?? textValue(data.hash) ?? textValue(data.transaction_hash) ?? textValue(data.tx_hash) ?? textValue(objectValue(data.transaction_id).hash);
  const fromValue = objectValue(data.from);
  const toValue = objectValue(data.to);
  const from = textValue(data.from) ?? textValue(fromValue.hash);
  const to = textValue(data.to) ?? textValue(toValue.hash);
  const symbol = textValue(token.symbol) ?? textValue(data.tokenSymbol) ?? (record.source === 'native' ? chain : undefined);
  const total = objectValue(data.total);
  const decimals = token.decimals ?? data.tokenDecimal ?? total.decimals ?? (chain === 'TRX' ? 6 : chain === 'BTC' ? 8 : 18);
  const rawAmount = data.value ?? total.value;
  const amount = formatAtomicAmount(rawAmount, decimals);
  return { hash, from, to, amount: amount && symbol ? `${amount} ${symbol}` : amount, label: record.source === 'token' ? symbol ?? 'Событие токена' : 'Транзакция' };
}
