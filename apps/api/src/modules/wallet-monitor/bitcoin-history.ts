const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
async function readBoundedJson(response: Response, label: string): Promise<unknown> {
  const len = Number(response.headers?.get('content-length') ?? 0);
  if (Number.isFinite(len) && len > MAX_RESPONSE_BYTES) throw new Error(`${label}: ответ превышает лимит 8 МБ`);
  const text = await response.text();
  if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) throw new Error(`${label}: ответ превышает лимит 8 МБ`);
  return JSON.parse(text) as unknown;
}

export interface BitcoinPage {
  records: Array<{ externalId: string; timestamp: Date; data: Record<string, unknown> }>;
  nextCursor: string | null;
}

export async function fetchBitcoinPage(address: string, cursor: string | null, since: Date | null, until: Date): Promise<BitcoinPage> {
  const suffix = cursor ? `/chain/${encodeURIComponent(cursor)}` : '/chain';
  const response = await fetch(`https://blockstream.info/api/address/${encodeURIComponent(address)}/txs${suffix}`, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Blockstream HTTP ${response.status}`);
  const payload: unknown = await readBoundedJson(response, 'Blockstream');
  if (!Array.isArray(payload)) throw new Error('Некорректный ответ Blockstream');
  const records: BitcoinPage['records'] = [];
  let reachedSince = false;
  for (const value of payload) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Некорректная транзакция Blockstream');
    const data = value as Record<string, unknown>;
    const status = data.status as { confirmed?: unknown; block_time?: unknown } | undefined;
    if (typeof data.txid !== 'string' || !data.txid) throw new Error('В транзакции отсутствует идентификатор');
    if (status?.confirmed !== true) continue;
    if (typeof status.block_time !== 'number') throw new Error('В транзакции отсутствует время блока');
    const timestamp = new Date(status.block_time * 1000);
    if (!Number.isFinite(timestamp.getTime())) throw new Error('Некорректное время блока');
    if (since && timestamp < since) reachedSince = true;
    if ((!since || timestamp >= since) && timestamp <= until) records.push({ externalId: data.txid, timestamp, data });
  }
  const last = payload[payload.length - 1] as { txid?: unknown } | undefined;
  return { records, nextCursor: !reachedSince && payload.length === 25 && typeof last?.txid === 'string' ? last.txid : null };
}
