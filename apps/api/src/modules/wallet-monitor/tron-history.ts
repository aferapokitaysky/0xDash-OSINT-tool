import { createHash } from 'node:crypto';

const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
async function readBoundedJson(response: Response, label: string): Promise<unknown> {
  const len = Number(response.headers?.get('content-length') ?? 0);
  if (Number.isFinite(len) && len > MAX_RESPONSE_BYTES) throw new Error(`${label}: ответ превышает лимит 8 МБ`);
  const text = await response.text();
  if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) throw new Error(`${label}: ответ превышает лимит 8 МБ`);
  return JSON.parse(text) as unknown;
}

export type TronStream = 'native' | 'token';
export interface TronPage {
  records: Array<{ externalId: string; timestamp: Date; data: Record<string, unknown> }>;
  nextCursor: string | null;
}

export async function fetchTronPage(address: string, stream: TronStream, cursor: string | null, since: Date | null, until: Date): Promise<TronPage> {
  const path = stream === 'token' ? 'transactions/trc20' : 'transactions';
  const url = new URL(`https://api.trongrid.io/v1/accounts/${encodeURIComponent(address)}/${path}`);
  url.searchParams.set('limit', '200');
  url.searchParams.set('only_confirmed', 'true');
  url.searchParams.set('order_by', 'block_timestamp,desc');
  url.searchParams.set('max_timestamp', String(until.getTime()));
  if (since) url.searchParams.set('min_timestamp', String(since.getTime()));
  if (cursor) url.searchParams.set('fingerprint', cursor);
  const apiKey = process.env.TRONGRID_API_KEY?.trim();
  const response = await fetch(url, {
    headers: apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {},
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`TronGrid HTTP ${response.status}`);
  const payload: unknown = await readBoundedJson(response, 'TronGrid');
  if (!payload || typeof payload !== 'object') throw new Error('Некорректный ответ TronGrid');
  const result = payload as { success?: boolean; data?: unknown; meta?: { fingerprint?: unknown } };
  if (result.success === false || !Array.isArray(result.data)) throw new Error('TronGrid не вернул список транзакций');
  const records = result.data.map((value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Некорректная транзакция TronGrid');
    const data = value as Record<string, unknown>;
    const timestamp = new Date(Number(data.block_timestamp));
    const transactionId = stream === 'token' ? data.transaction_id : data.txID;
    if (typeof transactionId !== 'string' || !transactionId || !Number.isFinite(timestamp.getTime())) {
      throw new Error('В транзакции отсутствует идентификатор или дата');
    }
    // Хеш исходной записи сохраняет несколько событий в одной транзакции.
    const digest = createHash('sha256').update(JSON.stringify(data)).digest('hex');
    return { externalId: `${transactionId}:${digest}`, timestamp, data };
  });
  const fingerprint = result.meta?.fingerprint;
  if (fingerprint !== undefined && typeof fingerprint !== 'string') throw new Error('Некорректный курсор TronGrid');
  return { records, nextCursor: fingerprint || null };
}
