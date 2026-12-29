import { createHash } from 'node:crypto';
import { readJsonLimited } from '../../common/read-json-limited';

export type EthereumHistoryStream = 'native' | 'token' | 'nft' | 'multiToken' | 'internal';

const ACTIONS: Record<EthereumHistoryStream, string> = {
  native: 'txlist', token: 'tokentx', nft: 'tokennfttx', multiToken: 'token1155tx', internal: 'txlistinternal',
};

export async function fetchRoutescanEthereumPage(address: string, stream: EthereumHistoryStream, cursor: string | null, since: Date | null, until: Date) {
  const page = cursor === null ? 1 : Number(cursor);
  if (!Number.isSafeInteger(page) || page < 1 || page > 1_000_000) throw new Error('Некорректный курсор Routescan');
  const url = new URL('https://api.routescan.io/v2/network/mainnet/evm/1/etherscan/api');
  for (const [key, value] of Object.entries({ module: 'account', action: ACTIONS[stream], address, page: String(page), offset: '100', sort: 'desc' })) url.searchParams.set(key, value);
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`Routescan HTTP ${response.status}`);
  const payload = await readJsonLimited(response, 'Routescan');
  if (!payload || typeof payload !== 'object') throw new Error('Некорректный ответ Routescan');
  const body = payload as { status?: unknown; message?: unknown; result?: unknown };
  if (!Array.isArray(body.result)) {
    if (body.status === '0' && typeof body.result === 'string' && /no transactions found/i.test(body.result)) return { records: [], nextCursor: null };
    throw new Error(`Routescan: ${typeof body.message === 'string' ? body.message.slice(0, 200) : 'история недоступна'}`);
  }
  const records: Array<{ externalId: string; timestamp: Date; data: Record<string, unknown> }> = [];
  let olderCount = 0;
  for (const item of body.result) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Некорректная транзакция Routescan');
    const data = item as Record<string, unknown>;
    const timestamp = new Date(Number(data.timeStamp) * 1000);
    if (typeof data.hash !== 'string' || !data.hash || !/^\d+$/.test(String(data.timeStamp ?? '')) || !Number.isFinite(timestamp.getTime())) throw new Error('В транзакции Routescan отсутствует идентификатор или дата');
    if (stream === 'internal' && (typeof data.traceId !== 'string' || !data.traceId)) throw new Error('Во внутреннем вызове Routescan отсутствует traceId');
    if (since && timestamp < since) olderCount++;
    if ((!since || timestamp >= since) && timestamp <= until) {
      const stableFields = [data.hash, data.logIndex, data.contractAddress, data.from, data.to, data.value, data.tokenID, data.tokenValue];
      const externalId = stream === 'native' ? data.hash : stream === 'internal' ? `${data.hash}:${data.traceId}` : `${data.hash}:${createHash('sha256').update(JSON.stringify(stableFields)).digest('hex')}`;
      records.push({ externalId, timestamp, data });
    }
  }
  const pageIsOlder = Boolean(since) && body.result.length > 0 && olderCount === body.result.length;
  return { records, nextCursor: !pageIsOlder && body.result.length === 100 ? String(page + 1) : null };
}
