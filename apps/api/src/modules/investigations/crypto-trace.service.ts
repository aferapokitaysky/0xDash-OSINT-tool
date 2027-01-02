import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EntityKind, SessionUser } from '@osint/types';
import { AccessControlService } from '../../common/access-control.service';
import { normalizeEntityValue } from '../../common/normalize-entity';
import { PrismaService } from '../prisma/prisma.service';

export type CryptoTraceChain =
  | 'auto'
  | 'ETH'
  | 'BNB'
  | 'POL'
  | 'ARB'
  | 'OP'
  | 'BASE'
  | 'AVAX'
  | 'BTC'
  | 'TRX'
  | 'SOL'
  | 'TON';

export type CryptoTraceDirection = 'both' | 'out' | 'in';

export interface CryptoTraceOptions {
  entityId: string;
  chain?: CryptoTraceChain;
  direction?: CryptoTraceDirection;
  depth?: number;
  limit?: number;
  minAmount?: number;
  stopOnKnownExchanges?: boolean;
}

export interface NormalizedTransfer {
  txHash: string;
  from: string;
  to: string;
  amount: number;
  symbol: string;
  timestamp: string;
  chain: Exclude<CryptoTraceChain, 'auto'>;
  explorerUrl: string;
  direction: 'out' | 'in';
  counterparty: string;
}

export interface CounterpartySummary {
  address: string;
  entityId?: string;
  chain: Exclude<CryptoTraceChain, 'auto'>;
  direction: 'out' | 'in';
  symbol: string;
  totalAmount: number;
  txCount: number;
  lastTimestamp: string;
  sampleTxHash: string;
  explorerUrl: string;
  attribution?: { label: string; category: 'exchange' | 'mixer' | 'sanctioned' | 'dex' | 'bridge' };
  hop: number;
}

export interface CryptoTraceResult {
  sourceEntityId: string;
  sourceAddress: string;
  chain: Exclude<CryptoTraceChain, 'auto'>;
  direction: CryptoTraceDirection;
  depth: number;
  nodesAdded: number;
  edgesAdded: number;
  totalTransfersScanned: number;
  stoppedAtKnown: string[];
  counterparties: CounterpartySummary[];
  transfers: NormalizedTransfer[];
}

const KNOWN_ATTRIBUTION: Record<
  string,
  { label: string; category: 'exchange' | 'mixer' | 'sanctioned' | 'dex' | 'bridge' }
> = {
  // OFAC Sanctioned / Mixers
  '0x8589427373d6d84e98730d7795d8f6f8731fda16': { label: 'Tornado Cash: Router', category: 'sanctioned' },
  '0x722122df12d4e14e13ac3b6895a86e84145b6967': { label: 'Tornado Cash: Proxy', category: 'sanctioned' },
  '0xd90e2f925da726b50c4ed8d0fb90ad053324f31b': { label: 'Tornado Cash: Main Router', category: 'sanctioned' },
  '0x098b716b8aaf21512996dc57eb0615e2383e2f96': { label: 'Lazarus / Ronin Exploiter', category: 'sanctioned' },
  // Major Exchanges
  '0x28c6c06298d514db089934071355e5743bf21d60': { label: 'Binance Hot Wallet 14', category: 'exchange' },
  '0x21a31ee1afc51d94c2efccaa2092ad1028285549': { label: 'Binance Hot Wallet 15', category: 'exchange' },
  '0xdfd5293d8e347dfe59e90efd55b2956a1343963d': { label: 'Binance Hot Wallet 16', category: 'exchange' },
  '0x8894e0a0c962cb723c1976a4421c95949be2d4e3': { label: 'Binance: BSC Hot Wallet 6', category: 'exchange' },
  '0xe2fc31f816a9b94326492132018c3aecc4a93ae1': { label: 'Binance: BSC Hot Wallet 7', category: 'exchange' },
  '0xf977814e90da44bfa03b6295a0616a897441acec': { label: 'Binance Hot Wallet 8', category: 'exchange' },
  '0x71660c4005ba85c37ccec55d0c4493e66fe775d3': { label: 'Coinbase Hot Wallet', category: 'exchange' },
  '0x503828976d22510aad0201ac7ec88293211d23da': { label: 'Coinbase Hot Wallet 2', category: 'exchange' },
  '0x6cc5f688a315f3dc28a7781717a9a798a59fda7b': { label: 'OKX Hot Wallet', category: 'exchange' },
  '0xf89d7b9c864f589bbf53a82105107622b35eaa40': { label: 'Bybit Hot Wallet', category: 'exchange' },
  '0x2910543af39aba0cd09dbb2d50200b3e800a63d2': { label: 'Kraken Hot Wallet', category: 'exchange' },
  '0x0d0707963952f2fba59dd06f2b425ace40b492fe': { label: 'Gate.io Hot Wallet', category: 'exchange' },
  '0x75e89d5979e4f6fba9f97c104c2f0afb3f1dcb88': { label: 'MEXC Hot Wallet', category: 'exchange' },
  // DEX / Bridges
  '0x10ed43c718714eb63d5aa57b78b54704e256024e': { label: 'PancakeSwap V2 Router', category: 'dex' },
  '0x13f4ea83d0bd40e75c8222255bc855a974568dd4': { label: 'PancakeSwap V3 Router', category: 'dex' },
  '0x7a250d5630b4cf539739df2c5dacb4c659f2488d': { label: 'Uniswap V2 Router', category: 'dex' },
  '0x68b3465833fb72a70ecdf485e0e4c7bd8665fc45': { label: 'Uniswap V3 Router', category: 'dex' },
  '0x1111111254eeb25477b68fb85ed929f73a960582': { label: '1inch Aggregation Router', category: 'dex' },
  // BTC Binance Cold/Hot
  '34xp4vrocgjym3xr7ycvpfhocnxv4twseo': { label: 'Binance BTC Cold Wallet', category: 'exchange' },
  'bc1qm34lsc65zpw79lxes69zkqmk6ee3ewf0j77s3h': { label: 'Binance BTC Hot Wallet', category: 'exchange' },
};

const EVM_TRACE_SPECS: Record<
  'ETH' | 'BNB' | 'POL' | 'ARB' | 'OP' | 'BASE' | 'AVAX',
  {
    chainId: number;
    nativeSymbol: string;
    blockscoutBase?: string;
    routescanChainId?: number;
    rpcUrl: string;
    txExplorer: string;
  }
> = {
  ETH: {
    chainId: 1,
    nativeSymbol: 'ETH',
    blockscoutBase: 'https://eth.blockscout.com/api/v2',
    rpcUrl: 'https://ethereum-rpc.publicnode.com',
    txExplorer: 'https://etherscan.io/tx/',
  },
  BNB: {
    chainId: 56,
    nativeSymbol: 'BNB',
    routescanChainId: 56,
    rpcUrl: 'https://bsc-rpc.publicnode.com',
    txExplorer: 'https://bscscan.com/tx/',
  },
  POL: {
    chainId: 137,
    nativeSymbol: 'POL',
    blockscoutBase: 'https://polygon.blockscout.com/api/v2',
    routescanChainId: 137,
    rpcUrl: 'https://polygon-bor-rpc.publicnode.com',
    txExplorer: 'https://polygonscan.com/tx/',
  },
  ARB: {
    chainId: 42161,
    nativeSymbol: 'ETH',
    blockscoutBase: 'https://arbitrum.blockscout.com/api/v2',
    routescanChainId: 42161,
    rpcUrl: 'https://arbitrum-one-rpc.publicnode.com',
    txExplorer: 'https://arbiscan.io/tx/',
  },
  OP: {
    chainId: 10,
    nativeSymbol: 'ETH',
    blockscoutBase: 'https://optimism.blockscout.com/api/v2',
    routescanChainId: 10,
    rpcUrl: 'https://optimism-rpc.publicnode.com',
    txExplorer: 'https://optimistic.etherscan.io/tx/',
  },
  BASE: {
    chainId: 8453,
    nativeSymbol: 'ETH',
    blockscoutBase: 'https://base.blockscout.com/api/v2',
    routescanChainId: 8453,
    rpcUrl: 'https://base-rpc.publicnode.com',
    txExplorer: 'https://basescan.org/tx/',
  },
  AVAX: {
    chainId: 43114,
    nativeSymbol: 'AVAX',
    routescanChainId: 43114,
    rpcUrl: 'https://avalanche-c-chain-rpc.publicnode.com',
    txExplorer: 'https://snowtrace.io/tx/',
  },
};

function formatAmountCompact(val: number): string {
  if (!Number.isFinite(val)) return '0';
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(2)}K`;
  if (val >= 1) return val.toFixed(2).replace(/\.00$/, '');
  if (val >= 0.001) return val.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  return val.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
}

function parseDecimals(raw: unknown, decimals = 18): number {
  if (raw === null || raw === undefined) return 0;
  const str = String(raw).trim();
  if (!str || str === '0') return 0;
  try {
    const val = BigInt(str);
    if (val === 0n) return 0;
    const base = 10n ** BigInt(Math.max(0, Math.min(30, decimals)));
    const whole = val / base;
    const frac = val % base;
    const fracStr = frac.toString().padStart(Math.max(1, decimals), '0').slice(0, 6);
    return Number(`${whole.toString()}.${fracStr}`);
  } catch {
    const n = Number(str);
    return Number.isFinite(n) ? n / Math.pow(10, decimals) : 0;
  }
}

export function detectBaseChain(address: string): Exclude<CryptoTraceChain, 'auto'> | 'EVM' | null {
  const v = address.trim();
  if (/^0x[a-fA-F0-9]{40}$/.test(v)) return 'EVM';
  if (/^(bc1[a-z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(v)) return 'BTC';
  if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(v)) return 'TRX';
  if (/^(EQ|UQ)[A-Za-z0-9_-]{46}$/.test(v)) return 'TON';
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v)) return 'SOL';
  return null;
}

@Injectable()
export class CryptoTraceService {
  private readonly logger = new Logger(CryptoTraceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accessControl: AccessControlService,
  ) {}

  private async detectBestEvmChain(address: string): Promise<'ETH' | 'BNB' | 'POL' | 'ARB' | 'OP' | 'BASE' | 'AVAX'> {
    const order: Array<'ETH' | 'BNB' | 'POL' | 'ARB' | 'OP' | 'BASE' | 'AVAX'> = [
      'BNB',
      'ETH',
      'POL',
      'ARB',
      'BASE',
      'OP',
      'AVAX',
    ];
    const results = await Promise.all(
      order.map(async (chain) => {
        const spec = EVM_TRACE_SPECS[chain];
        try {
          const res = await fetch(spec.rpcUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify([
              { jsonrpc: '2.0', id: 1, method: 'eth_getTransactionCount', params: [address, 'latest'] },
              { jsonrpc: '2.0', id: 2, method: 'eth_getBalance', params: [address, 'latest'] },
            ]),
            signal: AbortSignal.timeout(4_500),
          });
          if (!res.ok) return { chain, score: 0 };
          const arr = (await res.json()) as Array<{ id: number; result?: string }>;
          const txHex = arr.find((x) => x.id === 1)?.result ?? '0x0';
          const balHex = arr.find((x) => x.id === 2)?.result ?? '0x0';
          const txCount = parseInt(txHex, 16) || 0;
          const bal = parseDecimals(BigInt(balHex).toString(), 18);
          return { chain, score: txCount * 10 + (bal > 0 ? 5 : 0) };
        } catch {
          return { chain, score: 0 };
        }
      }),
    );
    results.sort((a, b) => b.score - a.score);
    return results[0]?.score > 0 ? results[0].chain : 'ETH';
  }

  private async fetchEvmTransfers(
    chain: 'ETH' | 'BNB' | 'POL' | 'ARB' | 'OP' | 'BASE' | 'AVAX',
    address: string,
  ): Promise<NormalizedTransfer[]> {
    const spec = EVM_TRACE_SPECS[chain];
    const lowerAddr = address.toLowerCase();
    const out: NormalizedTransfer[] = [];

    // 1. Blockscout v2 (native + token transfers, free, no key needed)
    if (spec.blockscoutBase) {
      try {
        const [txRes, tokRes] = await Promise.all([
          fetch(`${spec.blockscoutBase}/addresses/${address}/transactions`, {
            signal: AbortSignal.timeout(8_000),
          }).catch(() => null),
          fetch(`${spec.blockscoutBase}/addresses/${address}/token-transfers`, {
            signal: AbortSignal.timeout(8_000),
          }).catch(() => null),
        ]);

        if (txRes?.ok) {
          const json = (await txRes.json()) as { items?: any[] };
          for (const item of json.items ?? []) {
            const from = String(item?.from?.hash ?? '').toLowerCase();
            const to = String(item?.to?.hash ?? '').toLowerCase();
            const amount = parseDecimals(item?.value, 18);
            if (!from || !to || from === to || amount <= 0) continue;
            const direction: 'out' | 'in' = from === lowerAddr ? 'out' : 'in';
            const counterparty = direction === 'out' ? to : from;
            out.push({
              txHash: String(item.hash ?? ''),
              from,
              to,
              amount,
              symbol: spec.nativeSymbol,
              timestamp: String(item.timestamp ?? new Date().toISOString()),
              chain,
              explorerUrl: `${spec.txExplorer}${item.hash ?? ''}`,
              direction,
              counterparty,
            });
          }
        }

        if (tokRes?.ok) {
          const json = (await tokRes.json()) as { items?: any[] };
          for (const item of json.items ?? []) {
            const from = String(item?.from?.hash ?? '').toLowerCase();
            const to = String(item?.to?.hash ?? '').toLowerCase();
            const decimals = Number(item?.total?.decimals ?? item?.token?.decimals ?? 18);
            const amount = parseDecimals(item?.total?.value ?? item?.value, Number.isFinite(decimals) ? decimals : 18);
            const symbol = String(item?.token?.symbol ?? 'TOKEN').slice(0, 16);
            if (!from || !to || from === to || amount <= 0) continue;
            const direction: 'out' | 'in' = from === lowerAddr ? 'out' : 'in';
            const counterparty = direction === 'out' ? to : from;
            out.push({
              txHash: String(item.tx_hash ?? item.transaction_hash ?? ''),
              from,
              to,
              amount,
              symbol,
              timestamp: String(item.timestamp ?? new Date().toISOString()),
              chain,
              explorerUrl: `${spec.txExplorer}${item.tx_hash ?? item.transaction_hash ?? ''}`,
              direction,
              counterparty,
            });
          }
        }
      } catch (err) {
        this.logger.warn(`Blockscout trace failed on ${chain}: ${(err as Error).message}`);
      }
    }

    // 2. Routescan / Etherscan v2 fallback (essential for BNB Smart Chain, Avalanche, etc.)
    if (out.length === 0) {
      const etherscanKey = process.env.ETHERSCAN_API_KEY?.trim() || '';
      const baseUrls: string[] = [];
      if (etherscanKey) {
        baseUrls.push(`https://api.etherscan.io/v2/api?chainid=${spec.chainId}&apikey=${encodeURIComponent(etherscanKey)}`);
      }
      if (spec.routescanChainId) {
        baseUrls.push(`https://api.routescan.io/v2/network/mainnet/evm/${spec.routescanChainId}/etherscan/api?`);
      }

      for (const base of baseUrls) {
        try {
          const sep = base.endsWith('?') ? '' : '&';
          const [txRes, tokRes] = await Promise.all([
            fetch(`${base}${sep}module=account&action=txlist&address=${address}&sort=desc&page=1&offset=40`, {
              signal: AbortSignal.timeout(8_000),
            }).catch(() => null),
            fetch(`${base}${sep}module=account&action=tokentx&address=${address}&sort=desc&page=1&offset=40`, {
              signal: AbortSignal.timeout(8_000),
            }).catch(() => null),
          ]);

          if (txRes?.ok) {
            const json = (await txRes.json()) as { result?: any };
            if (Array.isArray(json.result)) {
              for (const item of json.result) {
                const from = String(item.from ?? '').toLowerCase();
                const to = String(item.to ?? '').toLowerCase();
                const amount = parseDecimals(item.value, 18);
                if (!from || !to || from === to || amount <= 0) continue;
                const direction: 'out' | 'in' = from === lowerAddr ? 'out' : 'in';
                const counterparty = direction === 'out' ? to : from;
                const ts = item.timeStamp ? new Date(Number(item.timeStamp) * 1000).toISOString() : new Date().toISOString();
                out.push({
                  txHash: String(item.hash ?? ''),
                  from,
                  to,
                  amount,
                  symbol: spec.nativeSymbol,
                  timestamp: ts,
                  chain,
                  explorerUrl: `${spec.txExplorer}${item.hash ?? ''}`,
                  direction,
                  counterparty,
                });
              }
            }
          }

          if (tokRes?.ok) {
            const json = (await tokRes.json()) as { result?: any };
            if (Array.isArray(json.result)) {
              for (const item of json.result) {
                const from = String(item.from ?? '').toLowerCase();
                const to = String(item.to ?? '').toLowerCase();
                const decimals = Number(item.tokenDecimal ?? 18);
                const amount = parseDecimals(item.value, Number.isFinite(decimals) ? decimals : 18);
                const symbol = String(item.tokenSymbol ?? 'TOKEN').slice(0, 16);
                if (!from || !to || from === to || amount <= 0) continue;
                const direction: 'out' | 'in' = from === lowerAddr ? 'out' : 'in';
                const counterparty = direction === 'out' ? to : from;
                const ts = item.timeStamp ? new Date(Number(item.timeStamp) * 1000).toISOString() : new Date().toISOString();
                out.push({
                  txHash: String(item.hash ?? ''),
                  from,
                  to,
                  amount,
                  symbol,
                  timestamp: ts,
                  chain,
                  explorerUrl: `${spec.txExplorer}${item.hash ?? ''}`,
                  direction,
                  counterparty,
                });
              }
            }
          }

          if (out.length > 0) break;
        } catch (err) {
          this.logger.warn(`Explorer trace failed on ${chain}: ${(err as Error).message}`);
        }
      }
    }

    return out;
  }

  private async fetchBtcTransfers(address: string): Promise<NormalizedTransfer[]> {
    const out: NormalizedTransfer[] = [];
    const urls = [
      `https://mempool.space/api/address/${encodeURIComponent(address)}/txs`,
      `https://blockstream.info/api/address/${encodeURIComponent(address)}/txs`,
    ];
    for (const url of urls) {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
        if (!res.ok) continue;
        const txs = (await res.json()) as any[];
        if (!Array.isArray(txs)) continue;
        for (const tx of txs.slice(0, 25)) {
          const txid = String(tx.txid ?? '');
          const ts = tx.status?.block_time
            ? new Date(Number(tx.status.block_time) * 1000).toISOString()
            : new Date().toISOString();
          const senders = new Set<string>(
            (tx.vin ?? [])
              .map((v: any) => v?.prevout?.scriptpubkey_address)
              .filter((a: any): a is string => typeof a === 'string'),
          );
          const isSender = senders.has(address);

          if (isSender) {
            for (const vout of tx.vout ?? []) {
              const recipient = vout?.scriptpubkey_address;
              if (typeof recipient !== 'string' || recipient === address) continue;
              const btc = Number(vout.value ?? 0) / 1e8;
              if (btc <= 0) continue;
              out.push({
                txHash: txid,
                from: address,
                to: recipient,
                amount: btc,
                symbol: 'BTC',
                timestamp: ts,
                chain: 'BTC',
                explorerUrl: `https://mempool.space/tx/${txid}`,
                direction: 'out',
                counterparty: recipient,
              });
            }
          } else {
            let receivedBtc = 0;
            for (const vout of tx.vout ?? []) {
              if (vout?.scriptpubkey_address === address) {
                receivedBtc += Number(vout.value ?? 0) / 1e8;
              }
            }
            if (receivedBtc > 0) {
              const primarySender = Array.from(senders).find((s) => s !== address);
              if (primarySender) {
                out.push({
                  txHash: txid,
                  from: primarySender,
                  to: address,
                  amount: receivedBtc,
                  symbol: 'BTC',
                  timestamp: ts,
                  chain: 'BTC',
                  explorerUrl: `https://mempool.space/tx/${txid}`,
                  direction: 'in',
                  counterparty: primarySender,
                });
              }
            }
          }
        }
        break;
      } catch (err) {
        this.logger.warn(`BTC trace failed (${url}): ${(err as Error).message}`);
      }
    }
    return out;
  }

  private async fetchTronTransfers(address: string): Promise<NormalizedTransfer[]> {
    const out: NormalizedTransfer[] = [];
    try {
      const trc20Res = await fetch(
        `https://api.trongrid.io/v1/accounts/${encodeURIComponent(address)}/transactions/trc20?limit=35`,
        { signal: AbortSignal.timeout(8_000) },
      ).catch(() => null);
      if (trc20Res?.ok) {
        const json = (await trc20Res.json()) as { data?: any[] };
        for (const item of json.data ?? []) {
          const from = String(item.from ?? '');
          const to = String(item.to ?? '');
          if (!from || !to || from === to) continue;
          const decimals = Number(item?.token_info?.decimals ?? 6);
          const amount = parseDecimals(item.value, Number.isFinite(decimals) ? decimals : 6);
          const symbol = String(item?.token_info?.symbol ?? 'TRC20').slice(0, 16);
          if (amount <= 0) continue;
          const direction: 'out' | 'in' = from === address ? 'out' : 'in';
          const counterparty = direction === 'out' ? to : from;
          const ts = item.block_timestamp ? new Date(Number(item.block_timestamp)).toISOString() : new Date().toISOString();
          out.push({
            txHash: String(item.transaction_id ?? ''),
            from,
            to,
            amount,
            symbol,
            timestamp: ts,
            chain: 'TRX',
            explorerUrl: `https://tronscan.org/#/transaction/${item.transaction_id ?? ''}`,
            direction,
            counterparty,
          });
        }
      }
    } catch (err) {
      this.logger.warn(`TRON trace failed: ${(err as Error).message}`);
    }
    return out;
  }

  private async fetchTonTransfers(address: string): Promise<NormalizedTransfer[]> {
    const out: NormalizedTransfer[] = [];
    try {
      const res = await fetch(
        `https://toncenter.com/api/v2/getTransactions?address=${encodeURIComponent(address)}&limit=25`,
        { signal: AbortSignal.timeout(8_000) },
      );
      if (!res.ok) return out;
      const json = (await res.json()) as { result?: any[] };
      for (const tx of json.result ?? []) {
        const hash = String(tx?.transaction_id?.hash ?? '');
        const ts = tx.utime ? new Date(Number(tx.utime) * 1000).toISOString() : new Date().toISOString();
        const inMsg = tx.in_msg;
        if (inMsg?.source && inMsg.source !== address) {
          const amount = parseDecimals(inMsg.value, 9);
          if (amount > 0) {
            out.push({
              txHash: hash,
              from: String(inMsg.source),
              to: address,
              amount,
              symbol: 'TON',
              timestamp: ts,
              chain: 'TON',
              explorerUrl: `https://tonviewer.com/transaction/${encodeURIComponent(hash)}`,
              direction: 'in',
              counterparty: String(inMsg.source),
            });
          }
        }
        for (const om of tx.out_msgs ?? []) {
          if (om?.destination && om.destination !== address) {
            const amount = parseDecimals(om.value, 9);
            if (amount > 0) {
              out.push({
                txHash: hash,
                from: address,
                to: String(om.destination),
                amount,
                symbol: 'TON',
                timestamp: ts,
                chain: 'TON',
                explorerUrl: `https://tonviewer.com/transaction/${encodeURIComponent(hash)}`,
                direction: 'out',
                counterparty: String(om.destination),
              });
            }
          }
        }
      }
    } catch (err) {
      this.logger.warn(`TON trace failed: ${(err as Error).message}`);
    }
    return out;
  }

  private async fetchSolTransfers(address: string): Promise<NormalizedTransfer[]> {
    const out: NormalizedTransfer[] = [];
    try {
      const sigRes = await fetch('https://api.mainnet-beta.solana.com', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getSignaturesForAddress',
          params: [address, { limit: 12 }],
        }),
        signal: AbortSignal.timeout(7_000),
      });
      if (!sigRes.ok) return out;
      const sigJson = (await sigRes.json()) as { result?: Array<{ signature: string; blockTime?: number }> };
      const sigs = (sigJson.result ?? []).slice(0, 8);
      if (sigs.length === 0) return out;

      const batchBody = sigs.map((s, idx) => ({
        jsonrpc: '2.0',
        id: idx + 1,
        method: 'getTransaction',
        params: [s.signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }],
      }));
      const txRes = await fetch('https://api.mainnet-beta.solana.com', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(batchBody),
        signal: AbortSignal.timeout(9_000),
      });
      if (!txRes.ok) return out;
      const txList = (await txRes.json()) as Array<{ id: number; result?: any }>;
      for (const entry of txList ?? []) {
        const tx = entry.result;
        const sig = sigs[entry.id - 1]?.signature ?? '';
        const ts = tx?.blockTime ? new Date(Number(tx.blockTime) * 1000).toISOString() : new Date().toISOString();
        const instructions = tx?.transaction?.message?.instructions ?? [];
        for (const ix of instructions) {
          const parsed = ix?.parsed;
          if (parsed?.type === 'transfer' && parsed?.info) {
            const from = String(parsed.info.source ?? '');
            const to = String(parsed.info.destination ?? '');
            const lamports = Number(parsed.info.lamports ?? 0);
            if (!from || !to || from === to || lamports <= 0) continue;
            if (from !== address && to !== address) continue;
            const direction: 'out' | 'in' = from === address ? 'out' : 'in';
            out.push({
              txHash: sig,
              from,
              to,
              amount: lamports / 1e9,
              symbol: 'SOL',
              timestamp: ts,
              chain: 'SOL',
              explorerUrl: `https://solscan.io/tx/${sig}`,
              direction,
              counterparty: direction === 'out' ? to : from,
            });
          }
        }
      }
    } catch (err) {
      this.logger.warn(`SOL trace failed: ${(err as Error).message}`);
    }
    return out;
  }

  private async fetchTransfersForChain(
    chain: Exclude<CryptoTraceChain, 'auto'>,
    address: string,
  ): Promise<NormalizedTransfer[]> {
    if (chain === 'BTC') return this.fetchBtcTransfers(address);
    if (chain === 'TRX') return this.fetchTronTransfers(address);
    if (chain === 'TON') return this.fetchTonTransfers(address);
    if (chain === 'SOL') return this.fetchSolTransfers(address);
    return this.fetchEvmTransfers(chain, address);
  }

  async traceWallet(
    investigationId: string,
    opts: CryptoTraceOptions,
    user: SessionUser,
  ): Promise<CryptoTraceResult> {
    const allowed = await this.accessControl.canAccessInvestigation(user, investigationId);
    if (!allowed) throw new ForbiddenException('Access denied to this investigation');

    const canSeeEntity = await this.accessControl.canAccessEntity(user, opts.entityId);
    if (!canSeeEntity) throw new ForbiddenException('Access denied to this entity');

    const attached = await this.prisma.investigationEntity.findUnique({
      where: { investigationId_entityId: { investigationId, entityId: opts.entityId } },
      select: { id: true },
    });
    if (!attached) {
      // Allow tracing wallets that appeared on this board via EntityRelation from an attached entity
      const linkedViaBoard = await this.prisma.entityRelation.findFirst({
        where: {
          OR: [
            { toId: opts.entityId, from: { investigations: { some: { investigationId } } } },
            { fromId: opts.entityId, to: { investigations: { some: { investigationId } } } },
          ],
        },
        select: { id: true },
      });
      if (!linkedViaBoard) {
        throw new ForbiddenException('Entity is not attached to this investigation');
      }
      await this.prisma.investigationEntity
        .create({
          data: {
            investigationId,
            entityId: opts.entityId,
            addedById: user.id,
            notes: 'Auto-attached from related board entity for crypto trace',
            tags: ['traced-source'],
          },
        })
        .catch(() => null);
    }

    const sourceEntity = await this.prisma.entity.findUnique({ where: { id: opts.entityId } });
    if (!sourceEntity) throw new NotFoundException('Entity not found');

    const address = sourceEntity.value.trim();
    const detectedBase = detectBaseChain(address);
    if (!detectedBase && (!opts.chain || opts.chain === 'auto')) {
      throw new BadRequestException('Не удалось определить блокчейн для этого адреса. Выберите сеть вручную.');
    }

    let chain: Exclude<CryptoTraceChain, 'auto'>;
    if (opts.chain && opts.chain !== 'auto') {
      chain = opts.chain;
    } else if (detectedBase === 'EVM') {
      chain = await this.detectBestEvmChain(address);
    } else {
      chain = detectedBase as Exclude<CryptoTraceChain, 'auto'>;
    }

    const direction: CryptoTraceDirection = opts.direction ?? 'out';
    const maxDepth = Math.max(1, Math.min(3, opts.depth ?? 1));
    const maxPerHop = Math.max(1, Math.min(25, opts.limit ?? 10));
    const minAmount = Math.max(0, opts.minAmount ?? 0);
    const stopOnKnownExchanges = opts.stopOnKnownExchanges ?? true;

    const visited = new Set<string>([address.toLowerCase()]);
    const stoppedAtKnown: string[] = [];
    const allTransfers: NormalizedTransfer[] = [];
    const allCounterparties: CounterpartySummary[] = [];

    let nodesAdded = 0;
    let edgesAdded = 0;

    let frontier: Array<{ address: string; entityId: string; hop: number }> = [
      { address, entityId: sourceEntity.id, hop: 1 },
    ];

    for (let currentHop = 1; currentHop <= maxDepth && frontier.length > 0; currentHop++) {
      const nextFrontier: Array<{ address: string; entityId: string; hop: number }> = [];

      for (const item of frontier) {
        const rawTxs = await this.fetchTransfersForChain(chain, item.address);
        const filtered = rawTxs.filter((t) => {
          if (direction !== 'both' && t.direction !== direction) return false;
          if (t.amount < minAmount) return false;
          return true;
        });
        allTransfers.push(...filtered);

        // Aggregate transfers by counterparty + direction + symbol
        const agg = new Map<
          string,
          {
            counterparty: string;
            direction: 'out' | 'in';
            symbol: string;
            totalAmount: number;
            txCount: number;
            lastTimestamp: string;
            sampleTxHash: string;
            explorerUrl: string;
          }
        >();

        for (const tx of filtered) {
          const key = `${tx.counterparty.toLowerCase()}|${tx.direction}|${tx.symbol}`;
          const prev = agg.get(key);
          if (!prev) {
            agg.set(key, {
              counterparty: tx.counterparty,
              direction: tx.direction,
              symbol: tx.symbol,
              totalAmount: tx.amount,
              txCount: 1,
              lastTimestamp: tx.timestamp,
              sampleTxHash: tx.txHash,
              explorerUrl: tx.explorerUrl,
            });
          } else {
            prev.totalAmount += tx.amount;
            prev.txCount += 1;
            if (tx.timestamp > prev.lastTimestamp) {
              prev.lastTimestamp = tx.timestamp;
              prev.sampleTxHash = tx.txHash;
              prev.explorerUrl = tx.explorerUrl;
            }
          }
        }

        const top = Array.from(agg.values())
          .sort((a, b) => b.totalAmount - a.totalAmount)
          .slice(0, maxPerHop);

        for (const cp of top) {
          const cleanCp = cp.counterparty.trim();
          const normCp = normalizeEntityValue(EntityKind.CRYPTO_WALLET, cleanCp);
          const attribution = KNOWN_ATTRIBUTION[cleanCp.toLowerCase()];

          // Upsert counterparty entity & attach to investigation (race-safe)
          const cpEntity = await this.prisma.entity.upsert({
            where: { kind_normalized: { kind: EntityKind.CRYPTO_WALLET as any, normalized: normCp } },
            create: {
              kind: EntityKind.CRYPTO_WALLET as any,
              value: cleanCp,
              normalized: normCp,
              createdById: user.id,
            },
            update: {},
          });

          const existingLink = await this.prisma.investigationEntity.findUnique({
            where: { investigationId_entityId: { investigationId, entityId: cpEntity.id } },
          });
          if (!existingLink) {
            await this.prisma.investigationEntity.upsert({
              where: { investigationId_entityId: { investigationId, entityId: cpEntity.id } },
              create: {
                investigationId,
                entityId: cpEntity.id,
                addedById: user.id,
                notes: attribution ? `${attribution.label} (${chain})` : `Traced hop ${currentHop} (${chain})`,
                tags: attribution ? [chain, attribution.category] : [chain, `hop-${currentHop}`],
              },
              update: {},
            });
            nodesAdded += 1;
          }

          // Create directional flow edge: source -> target matches actual money flow
          const fromId = cp.direction === 'out' ? item.entityId : cpEntity.id;
          const toId = cp.direction === 'out' ? cpEntity.id : item.entityId;
          const amtLabel = formatAmountCompact(cp.totalAmount);
          const relationLabel = `${cp.direction === 'out' ? 'OUT' : 'IN'} ${amtLabel} ${cp.symbol}${cp.txCount > 1 ? ` (${cp.txCount} tx)` : ''}`;

          const sourceTag = `crypto-trace:${chain}`;
          await this.prisma.entityRelation.upsert({
            where: {
              fromId_toId_relation_source: {
                fromId,
                toId,
                relation: relationLabel,
                source: sourceTag,
              },
            },
            update: {
              confidence: 1.0,
            },
            create: {
              fromId,
              toId,
              relation: relationLabel,
              confidence: 1.0,
              source: sourceTag,
            },
          });
          edgesAdded += 1;

          // Flag sanctioned / mixer counterparties as Findings (deduplicated per title)
          if (attribution && (attribution.category === 'sanctioned' || attribution.category === 'mixer')) {
            const findingTitle = `Связь с ${attribution.label} (${chain})`;
            const dupFinding = await this.prisma.finding.findFirst({
              where: {
                entityId: sourceEntity.id,
                source: 'crypto-trace',
                type: 'sanctioned_counterparty',
                title: findingTitle,
              },
              select: { id: true },
            });
            if (!dupFinding) {
              await this.prisma.finding.create({
                data: {
                  entityId: sourceEntity.id,
                  source: 'crypto-trace',
                  type: 'sanctioned_counterparty',
                  severity: 'CRITICAL' as any,
                  title: findingTitle,
                  description: `Обнаружен перевод ${amtLabel} ${cp.symbol} (${cp.txCount} tx) с адресом ${cp.counterparty} (${attribution.label}).`,
                  score: 95,
                },
              }).catch(() => null);
            }
          }

          allCounterparties.push({
            address: cp.counterparty,
            entityId: cpEntity.id,
            chain,
            direction: cp.direction,
            symbol: cp.symbol,
            totalAmount: Number(cp.totalAmount.toFixed(6)),
            txCount: cp.txCount,
            lastTimestamp: cp.lastTimestamp,
            sampleTxHash: cp.sampleTxHash,
            explorerUrl: cp.explorerUrl,
            attribution,
            hop: currentHop,
          });

          if (!visited.has(normCp)) {
            visited.add(normCp);
            if (stopOnKnownExchanges && attribution && (attribution.category === 'exchange' || attribution.category === 'mixer' || attribution.category === 'sanctioned')) {
              stoppedAtKnown.push(`${cp.counterparty} (${attribution.label})`);
            } else if (currentHop < maxDepth && nextFrontier.length < 6) {
              nextFrontier.push({ address: cp.counterparty, entityId: cpEntity.id, hop: currentHop + 1 });
            }
          }
        }
      }

      frontier = nextFrontier;
    }

    // Store structured trace snapshot as a ProviderResult on the source wallet
    await this.prisma.providerResult.create({
      data: {
        entityId: sourceEntity.id,
        provider: 'crypto-trace',
        status: 'OK',
        durationMs: 0,
        data: {
          chain,
          direction,
          depth: maxDepth,
          totalTransfersScanned: allTransfers.length,
          counterpartiesCount: allCounterparties.length,
          stoppedAtKnown,
          topFlows: allCounterparties.slice(0, 12).map((c) => ({
            address: c.address,
            direction: c.direction,
            amount: `${formatAmountCompact(c.totalAmount)} ${c.symbol}`,
            txCount: c.txCount,
            hop: c.hop,
            attribution: c.attribution?.label,
            txUrl: c.explorerUrl,
          })),
        } as any,
      },
    }).catch(() => null);

    await this.prisma.activityLog.create({
      data: {
        actorId: user.id,
        action: 'crypto.trace',
        targetType: 'Investigation',
        targetId: investigationId,
        metadata: {
          entityId: sourceEntity.id,
          address,
          chain,
          direction,
          depth: maxDepth,
          nodesAdded,
          edgesAdded,
        },
      },
    }).catch(() => null);

    return {
      sourceEntityId: sourceEntity.id,
      sourceAddress: address,
      chain,
      direction,
      depth: maxDepth,
      nodesAdded,
      edgesAdded,
      totalTransfersScanned: allTransfers.length,
      stoppedAtKnown,
      counterparties: allCounterparties,
      transfers: allTransfers.slice(0, 60),
    };
  }
}
