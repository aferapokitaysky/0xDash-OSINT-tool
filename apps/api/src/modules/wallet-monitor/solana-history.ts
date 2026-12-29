import { readJsonLimited } from '../../common/read-json-limited';

export async function fetchSolanaPage(address: string, cursor: string | null, since: Date | null, until: Date) {
  const endpoint = process.env.SOLANA_RPC_URL?.trim() || 'https://api.mainnet-beta.solana.com';
  const parsedEndpoint = new URL(endpoint);
  if (!['http:', 'https:'].includes(parsedEndpoint.protocol) || parsedEndpoint.username || parsedEndpoint.password) throw new Error('Некорректный адрес Solana RPC');
  const rpc = async (body: unknown): Promise<unknown> => {
    const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`Solana RPC HTTP ${response.status}`);
    return readJsonLimited(response, 'Solana RPC');
  };
  const signaturesPayload = await rpc({ jsonrpc: '2.0', id: 1, method: 'getSignaturesForAddress', params: [address, { limit: 10, commitment: 'finalized', ...(cursor ? { before: cursor } : {}) }] });
  if (!signaturesPayload || typeof signaturesPayload !== 'object') throw new Error('Некорректный ответ Solana RPC');
  const signaturesResponse = signaturesPayload as { result?: unknown; error?: unknown };
  if (signaturesResponse.error || !Array.isArray(signaturesResponse.result)) throw new Error('Solana RPC не вернул список подписей');
  const signatures = signaturesResponse.result as Array<{ signature?: unknown; blockTime?: unknown }>;
  if (!signatures.length) return { records: [], nextCursor: null };
  for (const signature of signatures) if (typeof signature.signature !== 'string' || typeof signature.blockTime !== 'number') throw new Error('Solana RPC не предоставил время или подпись транзакции');
  const detailsPayload = await rpc(signatures.map((signature, index) => ({ jsonrpc: '2.0', id: index + 1, method: 'getTransaction', params: [signature.signature, { encoding: 'jsonParsed', commitment: 'finalized', maxSupportedTransactionVersion: 0 }] })));
  if (!Array.isArray(detailsPayload)) throw new Error('Solana RPC не вернул транзакции');
  const details = new Map<number, unknown>();
  for (const value of detailsPayload) {
    if (!value || typeof value !== 'object') throw new Error('Некорректная транзакция Solana');
    const item = value as { id?: unknown; result?: unknown; error?: { code?: unknown } };
    if (item.error?.code === 429) throw new Error('Solana RPC ограничил частоту запросов. Настройте SOLANA_RPC_URL с подходящей квотой.');
    if (typeof item.id !== 'number' || item.error || !item.result || typeof item.result !== 'object') throw new Error('Solana RPC не предоставил данные транзакции');
    details.set(item.id, item.result);
  }
  const records: Array<{ externalId: string; timestamp: Date; data: Record<string, unknown> }> = [];
  let olderCount = 0;
  for (const [index, signature] of signatures.entries()) {
    const timestamp = new Date(Number(signature.blockTime) * 1000);
    if (!Number.isFinite(timestamp.getTime())) throw new Error('Некорректное время транзакции Solana');
    if (since && timestamp < since) olderCount++;
    const detail = details.get(index + 1);
    if (!detail) throw new Error('Solana RPC вернул неполный список транзакций');
    if ((!since || timestamp >= since) && timestamp <= until) records.push({ externalId: String(signature.signature), timestamp, data: detail as Record<string, unknown> });
  }
  const pageIsOlder = Boolean(since) && olderCount === signatures.length;
  return { records, nextCursor: pageIsOlder ? null : String(signatures[signatures.length - 1].signature) };
}
