import { readJsonLimited } from '../../common/read-json-limited';

export async function fetchHeliusPage(address: string, cursor: string | null, since: Date | null, until: Date) {
  const apiKey = process.env.HELIUS_API_KEY?.trim();
  if (!apiKey) throw new Error('Для продолжения загрузки необходим HELIUS_API_KEY');
  const paginationToken = cursor?.startsWith('helius:') ? cursor.slice(7) : undefined;
  if (cursor && (!paginationToken || !/^\d+:\d+$/.test(paginationToken))) throw new Error('Некорректный курсор Helius');
  const url = new URL('https://mainnet.helius-rpc.com/');
  url.searchParams.set('api-key', apiKey);
  const blockTime = { ...(since ? { gte: Math.floor(since.getTime() / 1000) } : {}), lte: Math.floor(until.getTime() / 1000) };
  let response: Response;
  try {
    response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(30_000), body: JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'getTransactionsForAddress', params: [address, {
        transactionDetails: 'full', encoding: 'jsonParsed', commitment: 'finalized', maxSupportedTransactionVersion: 0,
        sortOrder: 'desc', limit: 100, filters: { blockTime, tokenAccounts: 'all' }, ...(paginationToken ? { paginationToken } : {}),
      }],
    }) });
  } catch {
    throw new Error('Не удалось подключиться к Helius');
  }
  if (!response.ok) throw new Error(`Helius HTTP ${response.status}`);
  const payload = await readJsonLimited(response, 'Helius');
  if (!payload || typeof payload !== 'object') throw new Error('Некорректный ответ Helius');
  const envelope = payload as { result?: { data?: unknown; paginationToken?: unknown }; error?: unknown };
  if (envelope.error || !Array.isArray(envelope.result?.data)) throw new Error('Helius не предоставил историю транзакций');
  const records = envelope.result.data.map((value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Некорректная транзакция Helius');
    const data = value as Record<string, unknown>;
    const transaction = data.transaction as { signatures?: unknown } | undefined;
    const signature = Array.isArray(transaction?.signatures) ? transaction.signatures[0] : undefined;
    const timestamp = new Date(Number(data.blockTime) * 1000);
    if (typeof signature !== 'string' || !signature || typeof data.blockTime !== 'number' || !Number.isFinite(timestamp.getTime())) throw new Error('В транзакции Helius отсутствует подпись или дата');
    return { externalId: signature, timestamp, data };
  });
  const next = envelope.result.paginationToken;
  if (next != null && (typeof next !== 'string' || !/^\d+:\d+$/.test(next))) throw new Error('Некорректный курсор Helius');
  return { records, nextCursor: typeof next === 'string' && next ? `helius:${next}` : null };
}
