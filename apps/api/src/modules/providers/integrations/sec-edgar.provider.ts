import {
  BaseProvider,
  type ProviderMetadata,
  type ProviderRunContext,
  type ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind, type RiskSignal } from '@osint/types';

export interface SecTickerEntry {
  cik: string;
  ticker: string;
  title: string;
}

export interface SecFilingSummary {
  form: string;
  filedAt?: string;
  entityName?: string;
  cik?: string;
  accessionNo?: string;
  filingUrl?: string;
}

const SEC_USER_AGENT = '0xDash-OSINT/1.0 (osint@0xdash.local)';
const TICKERS_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
let tickersCache: { fetchedAt: number; entries: SecTickerEntry[] } | null = null;

function padCik(cik: string | number): string {
  return String(cik).replace(/\D/g, '').padStart(10, '0');
}

/**
 * Parse SEC `company_tickers.json` object into a normalized list of ticker entries.
 */
export function parseSecCompanyTickers(payload: unknown): SecTickerEntry[] {
  if (!payload || typeof payload !== 'object') return [];
  const entries: SecTickerEntry[] = [];
  for (const val of Object.values(payload as Record<string, unknown>)) {
    if (!val || typeof val !== 'object') continue;
    const rec = val as Record<string, unknown>;
    const cikRaw = rec.cik_str;
    const ticker = typeof rec.ticker === 'string' ? rec.ticker.trim().toUpperCase() : '';
    const title = typeof rec.title === 'string' ? rec.title.trim() : '';
    if ((typeof cikRaw === 'number' || typeof cikRaw === 'string') && ticker && title) {
      entries.push({
        cik: padCik(cikRaw),
        ticker,
        title,
      });
    }
  }
  return entries;
}

/**
 * Find the best matching SEC company ticker entry by exact ticker, exact name, or substring match.
 */
export function matchCompanyTicker(
  entries: SecTickerEntry[],
  query: string,
): SecTickerEntry | null {
  const norm = query.trim().toLowerCase();
  if (!norm) return null;
  const upper = norm.toUpperCase();

  // 1. Exact ticker match
  const exactTicker = entries.find((e) => e.ticker === upper);
  if (exactTicker) return exactTicker;

  // 2. Exact title match
  const exactTitle = entries.find((e) => e.title.toLowerCase() === norm);
  if (exactTitle) return exactTitle;

  // 3. Starts-with title match
  const startsWith = entries.find((e) => e.title.toLowerCase().startsWith(norm));
  if (startsWith) return startsWith;

  // 4. Substring title match (prefer shortest title for precision)
  const contains = entries
    .filter((e) => e.title.toLowerCase().includes(norm))
    .sort((a, b) => a.title.length - b.title.length);
  return contains[0] ?? null;
}

/**
 * Parse SEC EFTS `/LATEST/search-index` hits into concise filing summaries.
 */
export function parseEdgarSearchHits(payload: unknown, limit = 15): SecFilingSummary[] {
  if (!payload || typeof payload !== 'object') return [];
  const hitsObj = (payload as { hits?: Record<string, unknown> }).hits;
  const hits = hitsObj?.hits;
  if (!Array.isArray(hits)) return [];

  const filings: SecFilingSummary[] = [];
  for (const h of hits.slice(0, limit)) {
    if (!h || typeof h !== 'object') continue;
    const src = (h as { _source?: Record<string, unknown> })._source;
    if (!src || typeof src !== 'object') continue;

    const form =
      typeof src.form === 'string'
        ? src.form
        : Array.isArray(src.root_forms) && typeof src.root_forms[0] === 'string'
          ? src.root_forms[0]
          : 'FILING';

    const displayNames = Array.isArray(src.display_names) ? src.display_names : [];
    const entityName =
      typeof displayNames[0] === 'string'
        ? displayNames[0]
        : typeof src.entity_name === 'string'
          ? src.entity_name
          : undefined;

    const ciks = Array.isArray(src.ciks) ? src.ciks : [];
    const cik =
      typeof ciks[0] === 'string' || typeof ciks[0] === 'number'
        ? padCik(ciks[0])
        : undefined;

    const accessionNo = typeof src.adsh === 'string' ? src.adsh : undefined;
    const filedAt = typeof src.file_date === 'string' ? src.file_date : undefined;

    const filingUrl =
      cik && accessionNo
        ? `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accessionNo.replace(/-/g, '')}/`
        : undefined;

    filings.push({
      form,
      filedAt,
      entityName,
      cik,
      accessionNo,
      filingUrl,
    });
  }
  return filings;
}

async function getSecTickers(): Promise<SecTickerEntry[]> {
  const now = Date.now();
  if (tickersCache && now - tickersCache.fetchedAt < TICKERS_CACHE_TTL_MS) {
    return tickersCache.entries;
  }

  const res = await fetch('https://www.sec.gov/files/company_tickers.json', {
    signal: AbortSignal.timeout(12_000),
    headers: {
      Accept: 'application/json',
      'User-Agent': SEC_USER_AGENT,
    },
  });
  if (!res.ok) {
    return tickersCache?.entries ?? [];
  }
  const payload = (await res.json()) as unknown;
  const entries = parseSecCompanyTickers(payload);
  tickersCache = { fetchedAt: now, entries };
  return entries;
}

export class SecEdgarProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'sec-edgar',
    displayName: 'SEC EDGAR Corporate Filings',
    description:
      'Search US SEC EDGAR public filings (10-K, 10-Q, 8-K, S-1) and match CIK & stock ticker metadata',
    supports: [EntityKind.COMPANY],
    requiresApiKey: false,
    freeTier: 'Public SEC EDGAR EFTS & Company Tickers API (no API key)',
    homepage: 'https://www.sec.gov/edgar/search/',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<unknown>> {
    const company = ctx.value.trim();
    if (!company) return { data: null };

    const eftsUrl = `https://efts.sec.gov/LATEST/search-index?q=${encodeURIComponent(
      `"${company}"`,
    )}&forms=10-K,10-Q,8-K,S-1`;

    const [tickersRes, eftsRes] = await Promise.allSettled([
      getSecTickers(),
      fetch(eftsUrl, {
        signal: AbortSignal.timeout(12_000),
        headers: {
          Accept: 'application/json',
          'User-Agent': SEC_USER_AGENT,
        },
      }).then(async (res) => (res.ok ? ((await res.json()) as unknown) : null)),
    ]);

    const tickerEntries = tickersRes.status === 'fulfilled' ? tickersRes.value : [];
    const tickerMatch = matchCompanyTicker(tickerEntries, company);
    const eftsPayload = eftsRes.status === 'fulfilled' ? eftsRes.value : null;
    const filings = parseEdgarSearchHits(eftsPayload, 15);

    const totalHits =
      eftsPayload &&
      typeof eftsPayload === 'object' &&
      typeof ((eftsPayload as { hits?: { total?: { value?: unknown } } }).hits?.total?.value) ===
        'number'
        ? (eftsPayload as { hits: { total: { value: number } } }).hits.total.value
        : filings.length;

    if (!tickerMatch && filings.length === 0) {
      return {
        data: {
          query: company,
          matches_found: 0,
          filings: [],
          note: 'No SEC EDGAR company ticker or public filings found',
        },
      };
    }

    const cik = tickerMatch?.cik ?? filings[0]?.cik;
    const entityName = tickerMatch?.title ?? filings[0]?.entityName ?? company;

    const riskSignals: RiskSignal[] = [
      {
        type: 'sec_edgar_filings',
        severity: 'INFO',
        score: 1,
        description: `SEC EDGAR: ${entityName}${tickerMatch ? ` (${tickerMatch.ticker})` : ''}${cik ? ` · CIK ${cik}` : ''} · ${totalHits} filing(s) matched`,
      },
    ];

    return {
      data: {
        query: company,
        cik,
        ticker: tickerMatch?.ticker,
        entity_name: entityName,
        total_filings_matched: totalHits,
        recent_filings: filings,
        edgar_entity_url: cik
          ? `https://www.sec.gov/edgar/browse/?CIK=${encodeURIComponent(cik)}`
          : `https://www.sec.gov/edgar/search/#/q=${encodeURIComponent(company)}`,
      },
      riskSignals,
    };
  }
}
