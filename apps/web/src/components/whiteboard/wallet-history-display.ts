import type { WalletMonitor, WalletTransferRecord } from '@/lib/api';

export function walletMonitorStatus(monitor: WalletMonitor): string {
  if (!monitor.active) return 'Мониторинг остановлен. Сохранённая история доступна.';
  if (monitor.status === 'ERROR') return `Ошибка синхронизации: ${monitor.error || 'источник недоступен'}. Проверка будет повторена.`;
  if (monitor.status === 'PENDING') return 'Ожидание фонового задания.';
  if (monitor.status === 'SYNCING') return monitor.backfillDone ? 'Проверка новых записей продолжается.' : 'Первичная загрузка истории продолжается.';
  if (monitor.status === 'ACTIVE' && monitor.backfillDone) return 'Первичная загрузка завершена. Мониторинг включён.';
  return 'Состояние мониторинга уточняется.';
}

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

function integerValue(value: unknown): bigint | undefined {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return BigInt(value);
  if (typeof value === 'string' && /^\d+$/.test(value)) return BigInt(value);
  return undefined;
}

function utxoBalanceChange(data: Record<string, unknown>, currency: 'BTC' | 'LTC', address?: string): string | undefined {
  if (!address || !Array.isArray(data.vin) || !Array.isArray(data.vout)) return undefined;
  const zero = BigInt(0);
  let incoming = zero;
  let outgoing = zero;
  for (const input of data.vin) {
    const entry = objectValue(input);
    if (entry.is_coinbase === true) continue;
    const previous = objectValue(entry.prevout);
    const value = integerValue(previous.value);
    if (typeof previous.scriptpubkey_address !== 'string' || value === undefined) return undefined;
    if (previous.scriptpubkey_address === address) outgoing += value;
  }
  for (const output of data.vout) {
    const entry = objectValue(output);
    if (entry.scriptpubkey_address === address) {
      const value = integerValue(entry.value);
      if (value === undefined) return undefined;
      incoming += value;
    }
  }
  const delta = incoming - outgoing;
  const amount = formatAtomicAmount((delta < zero ? -delta : delta).toString(), 8);
  return amount === undefined ? undefined : `${delta > zero ? '+' : delta < zero ? '−' : ''}${amount} ${currency}`;
}

function blockbookBalanceChange(data: Record<string, unknown>, currency: 'DASH' | 'DOGE' | 'BCH', address?: string): string | undefined {
  if (!address || !Array.isArray(data.vin) || !Array.isArray(data.vout)) return undefined;
  const zero = BigInt(0);
  let incoming = zero;
  let outgoing = zero;
  for (const [entries, direction] of [[data.vin, 'in'], [data.vout, 'out']] as const) {
    for (const item of entries) {
      const entry = objectValue(item);
      if (direction === 'in' && typeof entry.coinbase === 'string') continue;
      const addresses = entry.addresses;
      if (!Array.isArray(addresses)) {
        if (entry.isAddress === false) continue;
        return undefined;
      }
      if (!addresses.includes(address)) continue;
      if (addresses.length !== 1) return undefined;
      const value = integerValue(entry.value);
      if (value === undefined) return undefined;
      if (direction === 'in') outgoing += value;
      else incoming += value;
    }
  }
  const delta = incoming - outgoing;
  const amount = formatAtomicAmount((delta < zero ? -delta : delta).toString(), 8);
  return amount === undefined ? undefined : `${delta > zero ? '+' : delta < zero ? '−' : ''}${amount} ${currency}`;
}

export function walletRecordSummary(record: WalletTransferRecord, chain: string, address?: string): { hash?: string; amount?: string; from?: string; to?: string; label: string } {
  const data = record.data;
  const token = objectValue(data.token_info ?? data.token);
  const transaction = objectValue(data.transaction);
  const hash = textValue(data.transaction_id) ?? textValue(data.txID) ?? textValue(data.txid) ?? textValue(data.hash) ?? textValue(data.transaction_hash) ?? textValue(data.tx_hash) ?? textValue(objectValue(data.transaction_id).hash) ?? (Array.isArray(transaction.signatures) ? textValue(transaction.signatures[0]) : undefined);
  if (chain === 'BTC' || chain === 'LTC') return { hash, amount: utxoBalanceChange(data, chain, address), label: 'Изменение баланса адреса' };
  if (chain === 'DASH' || chain === 'DOGE' || chain === 'BCH') return { hash, amount: blockbookBalanceChange(data, chain, address), label: 'Изменение баланса адреса' };
  if (chain === 'TRX' && record.source === 'native') {
    const contracts = objectValue(data.raw_data).contract;
    if (Array.isArray(contracts) && contracts.length === 1 && objectValue(contracts[0]).type === 'TransferContract') {
      const transfer = objectValue(objectValue(objectValue(contracts[0]).parameter).value);
      const amount = formatAtomicAmount(transfer.amount, 6);
      return { hash, from: textValue(transfer.owner_address), to: textValue(transfer.to_address), amount: amount === undefined ? undefined : `${amount} TRX`, label: 'Перевод TRX' };
    }
  }
  const fromValue = objectValue(data.from);
  const toValue = objectValue(data.to);
  const from = textValue(data.from) ?? textValue(fromValue.hash);
  const to = textValue(data.to) ?? textValue(toValue.hash);
  if (record.source === 'nft' || record.source === 'multiToken') {
    const tokenId = textValue(data.tokenID);
    const quantity = record.source === 'multiToken' ? textValue(data.tokenValue) : undefined;
    return { hash, from, to, label: `${record.source === 'nft' ? 'ERC-721' : 'ERC-1155'}${tokenId ? ` · ID ${tokenId}` : ''}`, amount: quantity ? `Количество: ${quantity}` : undefined };
  }
  const nativeSymbol = ['ARB', 'OP', 'BASE'].includes(chain) ? 'ETH' : chain;
  const isNative = record.source === 'native' || record.source === 'internal';
  const symbol = textValue(token.symbol) ?? textValue(data.tokenSymbol) ?? (isNative ? nativeSymbol : undefined);
  const total = objectValue(data.total);
  const nativeDecimals: Record<string, number> = { TRX: 6, BTC: 8, SOL: 9, TON: 9, ETH: 18, POL: 18, ARB: 18, OP: 18, BASE: 18, AVAX: 18, BNB: 18 };
  const decimals = token.decimals ?? data.tokenDecimal ?? total.decimals ?? (isNative ? nativeDecimals[chain] : undefined);
  const rawAmount = data.value ?? total.value;
  const amount = formatAtomicAmount(rawAmount, decimals);
  return { hash, from, to, amount: amount && symbol ? `${amount} ${symbol}` : amount, label: record.source === 'internal' ? (data.success === false || data.isError === '1' ? 'Внутренний вызов · ошибка выполнения' : 'Внутренний вызов') : record.source === 'token' ? symbol ?? 'Событие токена' : 'Транзакция' };
}
