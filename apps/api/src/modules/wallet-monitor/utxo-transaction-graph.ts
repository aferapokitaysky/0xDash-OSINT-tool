import { BadRequestException } from '@nestjs/common';

type Chain = 'BTC' | 'LTC' | 'DASH' | 'DOGE' | 'BCH';
export interface UtxoGraphEdge {
  address: string;
  direction: 'input' | 'output';
  index: number;
  amount: string | null;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function formatAtomic(value: unknown): string | null {
  const raw = typeof value === 'string' ? value : typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : '';
  if (!/^\d{1,21}$/.test(raw)) return null;
  const digits = raw.replace(/^0+(?=\d)/, '').padStart(9, '0');
  const fraction = digits.slice(-8).replace(/0+$/, '');
  return fraction ? `${digits.slice(0, -8)}.${fraction}` : digits.slice(0, -8);
}

export function parseUtxoTransactionGraph(chain: Chain, value: unknown, monitoredAddress: string) {
  const data = record(value);
  const txid = data?.txid;
  if (typeof txid !== 'string' || !/^[a-fA-F0-9]{64}$/.test(txid) || !Array.isArray(data?.vin) || !Array.isArray(data?.vout)) {
    throw new BadRequestException('Источник не предоставил входы и выходы транзакции');
  }
  const edges: UtxoGraphEdge[] = [];
  let omitted = 0;
  for (const [direction, entries] of [['input', data.vin], ['output', data.vout]] as const) {
    entries.forEach((item, index) => {
      const entry = record(item);
      if (!entry) { omitted++; return; }
      if (direction === 'input' && (entry.is_coinbase === true || typeof entry.coinbase === 'string')) return;
      const blockbook = chain === 'DASH' || chain === 'DOGE' || chain === 'BCH';
      const part = blockbook || direction === 'output' ? entry : record(entry.prevout);
      if (!part) { omitted++; return; }
      const addresses = blockbook ? part.addresses : [part.scriptpubkey_address];
      if (!Array.isArray(addresses) || addresses.length !== 1 || typeof addresses[0] !== 'string' || !/^(?:bitcoincash:)?[a-zA-Z0-9]{26,90}$/.test(addresses[0])) { omitted++; return; }
      edges.push({ address: addresses[0], direction, index, amount: formatAtomic(part.value) });
    });
  }
  if (!edges.some((edge) => edge.address === monitoredAddress)) throw new BadRequestException('В транзакции отсутствует адрес отслеживаемого кошелька');
  edges.sort((a, b) => Number(b.address === monitoredAddress) - Number(a.address === monitoredAddress));
  const limit = 40;
  return { txid: txid.toLowerCase(), edges: edges.slice(0, limit), omitted: omitted + Math.max(0, edges.length - limit) };
}
