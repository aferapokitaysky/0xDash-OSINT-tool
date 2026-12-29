import { readJsonLimited } from '../../common/read-json-limited';

type BlockbookChain = 'DASH' | 'DOGE' | 'BCH';
const SOURCES: Record<BlockbookChain, { base: string; coin: string; label: string }> = {
  DASH: { base: 'https://blockbook.dash.zelcore.io', coin: 'Dash', label: 'Dash Blockbook' },
  DOGE: { base: 'https://blockbook.doge.zelcore.io', coin: 'Dogecoin', label: 'Dogecoin Blockbook' },
  BCH: { base: 'https://blockbook.bch.zelcore.io', coin: 'Bcash', label: 'Bitcoin Cash Blockbook' },
};
const PAGE_SIZE = 10;

async function readBlockbook(url: URL, label: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`${label} HTTP ${response.status}`);
  return readJsonLimited(response, label);
}

export async function fetchBlockbookPage(chain: BlockbookChain, address: string, cursor: string | null, since: Date | null, until: Date) {
  const source = SOURCES[chain];
  let page = 1;
  let height: number;
  let previousLastId: string | undefined;
  if (cursor) {
    const parsed: unknown = JSON.parse(cursor);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`Некорректный курсор ${source.label}`);
    const value = parsed as { page?: unknown; height?: unknown; lastId?: unknown };
    if (!Number.isSafeInteger(value.page) || Number(value.page) < 2 || !Number.isSafeInteger(value.height) || Number(value.height) < 1 || typeof value.lastId !== 'string' || !value.lastId) throw new Error(`Некорректный курсор ${source.label}`);
    page = Number(value.page);
    height = Number(value.height);
    previousLastId = value.lastId;
  } else {
    const status = await readBlockbook(new URL('/api/v2', source.base), source.label);
    const blockbook = status && typeof status === 'object' ? (status as { blockbook?: { coin?: unknown; inSync?: unknown; bestHeight?: unknown } }).blockbook : undefined;
    if (blockbook?.coin !== source.coin || blockbook.inSync !== true || !Number.isSafeInteger(blockbook.bestHeight) || Number(blockbook.bestHeight) < 1) throw new Error(`Индекс ${source.label} не синхронизирован`);
    height = Number(blockbook.bestHeight);
  }
  const url = new URL(`/api/v2/address/${encodeURIComponent(address)}`, source.base);
  for (const [key, value] of Object.entries({ details: 'txs', page: String(page), pageSize: String(PAGE_SIZE), to: String(height) })) url.searchParams.set(key, value);
  const payload = await readBlockbook(url, source.label);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error(`Некорректный ответ ${source.label}`);
  const body = payload as { page?: unknown; totalPages?: unknown; transactions?: unknown; txs?: unknown };
  if (!Number.isSafeInteger(body.page) || Number(body.page) < 1) throw new Error(`Некорректная страница ${source.label}`);
  const transactions = body.transactions === undefined && body.page === 1 && body.totalPages === 1 && Number.isSafeInteger(body.txs) ? [] : body.transactions;
  if (!Array.isArray(transactions)) throw new Error(`${source.label} не вернул историю транзакций`);
  if (Number(body.page) !== page) {
    const last = transactions[transactions.length - 1] as { txid?: unknown } | undefined;
    if (Number(body.page) === page - 1 && last?.txid === previousLastId) return { records: [], nextCursor: null };
    throw new Error(`${source.label} вернул неожиданную страницу`);
  }
  const records: Array<{ externalId: string; timestamp: Date; data: Record<string, unknown> }> = [];
  let olderCount = 0;
  for (const item of transactions) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(`Некорректная транзакция ${source.label}`);
    const data = item as Record<string, unknown>;
    if (typeof data.txid !== 'string' || !data.txid) throw new Error(`В транзакции ${chain} отсутствует идентификатор`);
    if (data.confirmations === 0) continue;
    if (!Number.isSafeInteger(data.blockHeight) || Number(data.blockHeight) < 1 || Number(data.blockHeight) > height || typeof data.blockTime !== 'number') throw new Error(`В транзакции ${chain} отсутствуют данные блока`);
    const timestamp = new Date(data.blockTime * 1000);
    if (!Number.isFinite(timestamp.getTime())) throw new Error(`Некорректное время транзакции ${chain}`);
    if (since && timestamp < since) olderCount++;
    if ((!since || timestamp >= since) && timestamp <= until) records.push({ externalId: data.txid, timestamp, data });
  }
  const last = transactions[transactions.length - 1] as { txid?: unknown } | undefined;
  const allOlder = Boolean(since) && transactions.length > 0 && olderCount === transactions.length;
  if (!allOlder && transactions.length >= PAGE_SIZE && typeof last?.txid !== 'string') throw new Error(`В транзакции ${chain} отсутствует идентификатор для продолжения`);
  return { records, nextCursor: !allOlder && transactions.length >= PAGE_SIZE ? JSON.stringify({ page: page + 1, height, lastId: last?.txid }) : null };
}

