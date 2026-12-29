import { readJsonLimited } from '../../common/read-json-limited';

export interface BitcoinPage {
  records: Array<{ externalId: string; timestamp: Date; data: Record<string, unknown> }>;
  nextCursor: string | null;
}

export async function fetchBitcoinPage(address: string, cursor: string | null, since: Date | null, until: Date, chain: 'BTC' | 'LTC' = 'BTC'): Promise<BitcoinPage> {
  const suffix = cursor ? `/chain/${encodeURIComponent(cursor)}` : '/chain';
  const source = chain === 'LTC' ? 'Litecoin Space' : 'Blockstream';
  const base = chain === 'LTC' ? 'https://litecoinspace.org/api' : 'https://blockstream.info/api';
  const response = await fetch(`${base}/address/${encodeURIComponent(address)}/txs${suffix}`, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`${source} HTTP ${response.status}`);
  const payload: unknown = await readJsonLimited(response, source);
  if (!Array.isArray(payload)) throw new Error('Некорректный ответ Blockstream');
  const records: BitcoinPage['records'] = [];
  let confirmedCount = 0;
  let olderCount = 0;
  for (const value of payload) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Некорректная транзакция Blockstream');
    const data = value as Record<string, unknown>;
    const status = data.status as { confirmed?: unknown; block_time?: unknown } | undefined;
    if (typeof data.txid !== 'string' || !data.txid) throw new Error('В транзакции отсутствует идентификатор');
    if (status?.confirmed !== true) continue;
    confirmedCount++;
    if (typeof status.block_time !== 'number') throw new Error('В транзакции отсутствует время блока');
    const timestamp = new Date(status.block_time * 1000);
    if (!Number.isFinite(timestamp.getTime())) throw new Error('Некорректное время блока');
    if (since && timestamp < since) olderCount++;
    if ((!since || timestamp >= since) && timestamp <= until) records.push({ externalId: data.txid, timestamp, data });
  }
  const last = payload[payload.length - 1] as { txid?: unknown } | undefined;
  const pageIsOlder = Boolean(since) && confirmedCount > 0 && olderCount === confirmedCount;
  return { records, nextCursor: !pageIsOlder && payload.length === 25 && typeof last?.txid === 'string' ? last.txid : null };
}
