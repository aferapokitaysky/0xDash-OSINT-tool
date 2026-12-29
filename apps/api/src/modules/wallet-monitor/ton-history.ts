import { readJsonLimited } from '../../common/read-json-limited';

export async function fetchTonPage(address: string, cursor: string | null, since: Date | null, until: Date) {
  const url = new URL('https://toncenter.com/api/v2/getTransactions');
  url.searchParams.set('address', address);
  url.searchParams.set('limit', '10');
  url.searchParams.set('archival', 'true');
  if (cursor) {
    const parsed: unknown = JSON.parse(cursor);
    if (!parsed || typeof parsed !== 'object') throw new Error('Некорректный курсор TON');
    const { lt, hash } = parsed as { lt?: unknown; hash?: unknown };
    if (typeof lt !== 'string' || !/^\d+$/.test(lt) || typeof hash !== 'string' || !hash || hash.length > 100) throw new Error('Некорректный курсор TON');
    url.searchParams.set('lt', lt);
    url.searchParams.set('hash', hash);
  }
  const key = process.env.TONCENTER_API_KEY?.trim();
  const response = await fetch(url, { headers: key ? { 'X-API-Key': key } : {}, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Toncenter HTTP ${response.status}`);
  const payload = await readJsonLimited(response, 'Toncenter');
  if (!payload || typeof payload !== 'object') throw new Error('Некорректный ответ Toncenter');
  const body = payload as { ok?: unknown; result?: unknown; error?: unknown };
  if (body.ok !== true || !Array.isArray(body.result)) throw new Error(`Toncenter: ${typeof body.error === 'string' ? body.error.slice(0, 200) : 'история недоступна'}`);
  const records: Array<{ externalId: string; timestamp: Date; data: Record<string, unknown> }> = [];
  let olderCount = 0;
  let lastCursor: string | null = null;
  for (const item of body.result) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Некорректная транзакция TON');
    const data = item as Record<string, unknown>;
    const transactionId = data.transaction_id as { lt?: unknown; hash?: unknown } | undefined;
    const timestamp = new Date(Number(data.utime) * 1000);
    if (typeof transactionId?.lt !== 'string' || !/^\d+$/.test(transactionId.lt) || typeof transactionId.hash !== 'string' || !transactionId.hash || !Number.isFinite(timestamp.getTime())) throw new Error('В транзакции TON отсутствуют время или идентификатор');
    lastCursor = JSON.stringify({ lt: transactionId.lt, hash: transactionId.hash });
    if (since && timestamp < since) olderCount++;
    if ((!since || timestamp >= since) && timestamp <= until) records.push({ externalId: `${transactionId.lt}:${transactionId.hash}`, timestamp, data });
  }
  if (lastCursor && lastCursor === cursor && body.result.length >= 10) throw new Error('Toncenter вернул неизменившийся курсор');
  const pageIsOlder = Boolean(since) && body.result.length > 0 && olderCount === body.result.length;
  return { records, nextCursor: !pageIsOlder && body.result.length >= 10 ? lastCursor : null };
}
