import { createHash } from 'node:crypto';

const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
async function readBoundedJson(response: Response, label: string): Promise<unknown> {
  const len = Number(response.headers?.get('content-length') ?? 0);
  if (Number.isFinite(len) && len > MAX_RESPONSE_BYTES) throw new Error(`${label}: ответ превышает лимит 8 МБ`);
  const text = await response.text();
  if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) throw new Error(`${label}: ответ превышает лимит 8 МБ`);
  return JSON.parse(text) as unknown;
}

const BASE_URLS: Record<string, string> = {
  ETH: 'https://eth.blockscout.com/api/v2',
  POL: 'https://polygon.blockscout.com/api/v2',
  ARB: 'https://arbitrum.blockscout.com/api/v2',
  OP: 'https://optimism.blockscout.com/api/v2',
  BASE: 'https://base.blockscout.com/api/v2',
};

export function supportsBlockscout(chain: string): boolean { return Boolean(BASE_URLS[chain]); }

export async function fetchEvmPage(chain: string, address: string, stream: 'native' | 'token', cursor: string | null, since: Date | null, until: Date) {
  const base = BASE_URLS[chain];
  if (!base) throw new Error('Для сети не настроен источник истории');
  const path = stream === 'token' ? 'token-transfers' : 'transactions';
  const url = new URL(`${base}/addresses/${encodeURIComponent(address)}/${path}`);
  if (cursor) {
    const parameters: unknown = JSON.parse(cursor);
    if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters)) throw new Error('Некорректный курсор Blockscout');
    for (const [key, value] of Object.entries(parameters)) {
      if (!/^[a-z_]+$/.test(key) || !['string', 'number', 'boolean'].includes(typeof value)) throw new Error('Некорректный параметр курсора Blockscout');
      url.searchParams.set(key, String(value));
    }
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Blockscout HTTP ${response.status}`);
  const payload: unknown = await readBoundedJson(response, 'Blockscout');
  if (!payload || typeof payload !== 'object') throw new Error('Некорректный ответ Blockscout');
  const body = payload as { items?: unknown; next_page_params?: unknown };
  if (!Array.isArray(body.items)) throw new Error('Blockscout не вернул список транзакций');
  const records: Array<{ externalId: string; timestamp: Date; data: Record<string, unknown> }> = [];
  let reachedSince = false;
  for (const value of body.items) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Некорректная транзакция Blockscout');
    const data = value as Record<string, unknown>;
    const hash = stream === 'native' ? data.hash : data.transaction_hash ?? data.tx_hash;
    const timestamp = new Date(String(data.timestamp ?? data.block_timestamp ?? ''));
    if (typeof hash !== 'string' || !hash || !Number.isFinite(timestamp.getTime())) throw new Error('В транзакции Blockscout отсутствует идентификатор или дата');
    if (since && timestamp < since) reachedSince = true;
    if ((!since || timestamp >= since) && timestamp <= until) {
      const eventId = stream === 'native' ? hash : `${hash}:${String(data.log_index ?? createHash('sha256').update(JSON.stringify(data)).digest('hex'))}`;
      records.push({ externalId: eventId, timestamp, data });
    }
  }
  return { records, nextCursor: !reachedSince && body.next_page_params ? JSON.stringify(body.next_page_params) : null };
}
