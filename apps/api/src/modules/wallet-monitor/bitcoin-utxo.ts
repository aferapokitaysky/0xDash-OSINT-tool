import { readJsonLimited } from '../../common/read-json-limited';

export interface BitcoinUtxo { txid: string; vout: number; value: number; status: { confirmed: boolean; block_height?: number; block_hash?: string; block_time?: number } }

export async function fetchBitcoinUtxos(address: string): Promise<BitcoinUtxo[]> {
  const response = await fetch(`https://blockstream.info/api/address/${encodeURIComponent(address)}/utxo`, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Blockstream HTTP ${response.status}`);
  const payload = await readJsonLimited(response, 'Blockstream');
  if (!Array.isArray(payload)) throw new Error('Некорректный ответ Blockstream');
  return payload.map((value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Некорректный UTXO');
    const item = value as Partial<BitcoinUtxo>;
    if (typeof item.txid !== 'string' || !/^[a-f0-9]{64}$/i.test(item.txid) || !Number.isSafeInteger(item.vout) || (item.vout as number) < 0 || !Number.isSafeInteger(item.value) || (item.value as number) < 0 || typeof item.status?.confirmed !== 'boolean') throw new Error('В ответе Blockstream отсутствуют данные UTXO');
    return item as BitcoinUtxo;
  });
}
