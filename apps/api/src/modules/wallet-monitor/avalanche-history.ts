import { createHash } from 'node:crypto';

export async function fetchAvalanchePage(address: string, stream: 'native' | 'token', cursor: string | null, since: Date | null, until: Date) {
  return fetchExplorerPage('AVAX', address, stream, cursor, since, until);
}

export async function fetchExplorerPage(chain: 'AVAX' | 'BNB', address: string, stream: 'native' | 'token', cursor: string | null, since: Date | null, until: Date) {
  const page = cursor === null ? 1 : Number(cursor);
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000000) throw new Error('Некорректный курсор обозревателя');
  const key = process.env.ETHERSCAN_API_KEY?.trim();
  if (chain === 'BNB' && !key) throw new Error('Для BNB нужен ETHERSCAN_API_KEY с доступом к BNB Smart Chain');
  const url = new URL(chain === 'AVAX' ? 'https://api.routescan.io/v2/network/mainnet/evm/43114/etherscan/api' : 'https://api.etherscan.io/v2/api');
  if (chain === 'BNB') { url.searchParams.set('chainid', '56'); url.searchParams.set('apikey', key!); }
  for (const [key, value] of Object.entries({ module: 'account', action: stream === 'token' ? 'tokentx' : 'txlist', address, page: String(page), offset: '100', sort: 'desc' })) url.searchParams.set(key, value);
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Routescan HTTP ${response.status}`);
  const declared = Number(response.headers.get('content-length') ?? 0);
  if (declared > 8 * 1024 * 1024) throw new Error('Ответ Routescan превышает лимит 8 МБ');
  const text = await response.text();
  if (Buffer.byteLength(text, 'utf8') > 8 * 1024 * 1024) throw new Error('Ответ Routescan превышает лимит 8 МБ');
  const body: unknown = JSON.parse(text);
  if (!body || typeof body !== 'object') throw new Error('Некорректный ответ Routescan');
  const result = body as { status?: unknown; message?: unknown; result?: unknown };
  if (!Array.isArray(result.result)) {
    if (result.status === '0' && typeof result.result === 'string' && /no transactions found/i.test(result.result)) return { records: [], nextCursor: null };
    throw new Error(`Routescan: ${String(result.message ?? 'нет данных')}`);
  }
  const records: Array<{ externalId: string; timestamp: Date; data: Record<string, unknown> }> = [];
  let reachedSince = false;
  for (const item of result.result) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Некорректная транзакция Routescan');
    const data = item as Record<string, unknown>;
    const timestamp = new Date(Number(data.timeStamp) * 1000);
    if (typeof data.hash !== 'string' || !data.hash || !Number.isFinite(timestamp.getTime())) throw new Error('В транзакции Routescan отсутствует идентификатор или дата');
    if (since && timestamp < since) reachedSince = true;
    if ((!since || timestamp >= since) && timestamp <= until) {
      const stable = [data.hash, data.logIndex, data.contractAddress, data.from, data.to, data.value, data.tokenSymbol];
      const externalId = stream === 'native' ? data.hash : `${data.hash}:${createHash('sha256').update(JSON.stringify(stable)).digest('hex')}`;
      records.push({ externalId, timestamp, data });
    }
  }
  return { records, nextCursor: !reachedSince && result.result.length === 100 ? String(page + 1) : null };
}
