import { BaseProvider, ProviderMetadata, ProviderRunContext, ProviderRunResult } from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';
import { readJsonLimited } from '../../../common/read-json-limited';

const NETWORKS = [
  { chain: 'ETH', url: 'https://ethereum-rpc.publicnode.com' },
  { chain: 'BNB', url: 'https://bsc-rpc.publicnode.com' },
  { chain: 'POL', url: 'https://polygon-bor-rpc.publicnode.com' },
  { chain: 'ARB', url: 'https://arbitrum-one-rpc.publicnode.com' },
  { chain: 'OP', url: 'https://optimism-rpc.publicnode.com' },
  { chain: 'BASE', url: 'https://base-rpc.publicnode.com' },
  { chain: 'AVAX', url: 'https://avalanche-c-chain-rpc.publicnode.com' },
] as const;

export interface ContractObservation { chain: string; status: 'contract' | 'no_code' | 'unavailable'; bytecodeBytes?: number }

export async function inspectContractCode(address: string): Promise<ContractObservation[]> {
  if (!/^0x[a-fA-F0-9]{40}$/.test(address)) throw new Error('Требуется EVM-адрес');
  return Promise.all(NETWORKS.map(async ({ chain, url }): Promise<ContractObservation> => {
    try {
      const response = await fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getCode', params: [address, 'latest'] }),
      });
      if (!response.ok) return { chain, status: 'unavailable' };
      const result = await readJsonLimited(response, 'RPC');
      if (!result || typeof result !== 'object') return { chain, status: 'unavailable' };
      const code = (result as { result?: unknown; error?: unknown }).result;
      if (typeof code !== 'string' || !/^0x(?:[a-fA-F0-9]{2})*$/.test(code)) return { chain, status: 'unavailable' };
      const bytecodeBytes = (code.length - 2) / 2;
      return { chain, status: bytecodeBytes ? 'contract' : 'no_code', bytecodeBytes };
    } catch {
      return { chain, status: 'unavailable' };
    }
  }));
}

export class CryptoContractProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'crypto-contract', displayName: 'Смарт-контракт EVM',
    description: 'Проверяет наличие байткода на адресе в поддерживаемых сетях EVM.',
    supports: [EntityKind.CRYPTO_WALLET], requiresApiKey: false, freeTier: 'Публичные RPC',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult> {
    if (!/^0x[a-fA-F0-9]{40}$/.test(ctx.value.trim())) return { data: null };
    const networks = await inspectContractCode(ctx.value.trim());
    if (networks.every((network) => network.status === 'unavailable')) throw new Error('Ни один RPC не ответил');
    const found = networks.filter((network) => network.status === 'contract');
    return {
      data: { address: ctx.value.trim(), checkedAt: new Date().toISOString(), networks },
      riskSignals: found.length ? [{ type: 'contract_code_present', severity: 'INFO', score: 0, description: `Байткод обнаружен в сетях: ${found.map((network) => network.chain).join(', ')}. Наличие кода не является оценкой безопасности.` }] : [],
    };
  }
}
