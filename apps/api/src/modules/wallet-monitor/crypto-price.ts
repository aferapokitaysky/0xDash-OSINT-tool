import { readJsonLimited } from '../../common/read-json-limited';

const NATIVE_COINS: Record<string, string> = {
  BTC: 'coingecko:bitcoin', LTC: 'coingecko:litecoin', DASH: 'coingecko:dash', DOGE: 'coingecko:dogecoin', BCH: 'coingecko:bitcoin-cash', TRX: 'coingecko:tron', SOL: 'coingecko:solana', TON: 'coingecko:the-open-network',
  ETH: 'coingecko:ethereum', ARB: 'coingecko:ethereum', OP: 'coingecko:ethereum', BASE: 'coingecko:ethereum',
  POL: 'coingecko:matic-network', BNB: 'coingecko:binancecoin', AVAX: 'coingecko:avalanche-2',
};
const TOKEN_CHAINS: Record<string, string> = {
  ETH: 'ethereum', ARB: 'arbitrum', OP: 'optimism', BASE: 'base', POL: 'polygon', BNB: 'bsc', AVAX: 'avax', TRX: 'tron',
};

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function priceCoin(chain: string, source: string, data: unknown): string | null {
  if (source === 'native' || source === 'internal') return NATIVE_COINS[chain] ?? null;
  if (source !== 'token' || !TOKEN_CHAINS[chain]) return null;
  const record = object(data);
  const token = object(record.token_info ?? record.token);
  const address = token.address ?? token.address_hash ?? record.contractAddress;
  if (typeof address !== 'string') return null;
  const valid = chain === 'TRX' ? /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address) : /^0x[a-fA-F0-9]{40}$/.test(address);
  return valid ? `${TOKEN_CHAINS[chain]}:${chain === 'TRX' ? address : address.toLowerCase()}` : null;
}

export async function historicalPrice(chain: string, source: string, data: unknown, occurredAt: Date) {
  const coin = priceCoin(chain, source, data);
  if (!coin) return null;
  const timestamp = Math.floor(occurredAt.getTime() / 1000);
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) throw new Error('Некорректная дата транзакции');
  const url = `https://coins.llama.fi/prices/historical/${timestamp}/${encodeURIComponent(coin)}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(12_000), headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error(`DeFiLlama HTTP ${response.status}`);
  const payload = await readJsonLimited(response, 'DeFiLlama');
  const result = object(object(payload).coins)[coin];
  if (!result || typeof result !== 'object') return null;
  const value = object(result);
  if (typeof value.price !== 'number' || !Number.isFinite(value.price) || value.price < 0 || typeof value.timestamp !== 'number' || !Number.isFinite(value.timestamp)) return null;
  return { coin, usd: value.price, timestamp: value.timestamp, symbol: typeof value.symbol === 'string' ? value.symbol : null, confidence: typeof value.confidence === 'number' ? value.confidence : null, source: 'DeFiLlama' };
}
