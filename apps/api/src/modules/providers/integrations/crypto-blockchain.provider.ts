import {
  BaseProvider,
  ProviderMetadata,
  ProviderRunContext,
  ProviderRunResult,
} from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';

const KNOWN_WALLET_LABELS: Record<string, { label: string; category: 'sanctioned' | 'mixer' | 'exchange' }> = {
  // Public OFAC-sanctioned Tornado Cash & Ronin/Lazarus addresses
  '0x8589427373d6d84e98730d7795d8f6f8731fda16': { label: 'Tornado Cash: Router (OFAC Sanctioned)', category: 'sanctioned' },
  '0x722122df12d4e14e13ac3b6895a86e84145b6967': { label: 'Tornado Cash: Proxy (OFAC Sanctioned)', category: 'sanctioned' },
  '0xd90e2f925da726b50c4ed8d0fb90ad053324f31b': { label: 'Tornado Cash: Main Router (OFAC Sanctioned)', category: 'sanctioned' },
  '0x098b716b8aaf21512996dc57eb0615e2383e2f96': { label: 'Lazarus Group / Ronin Bridge Exploiter (OFAC)', category: 'sanctioned' },
  // Well-known public exchange hot wallets
  '0x28c6c06298d514db089934071355e5743bf21d60': { label: 'Binance Hot Wallet 14', category: 'exchange' },
  '0x21a31ee1afc51d94c2efccaa2092ad1028285549': { label: 'Binance Hot Wallet 15', category: 'exchange' },
  '0x71660c4005ba85c37ccec55d0c4493e66fe775d3': { label: 'Coinbase Hot Wallet', category: 'exchange' },
};

async function fetchUsdSpot(symbol: 'BTC' | 'ETH' | 'SOL' | 'LTC' | 'DOGE' | 'TRX' | 'BNB' | 'POL' | 'MATIC' | 'AVAX' | 'TON'): Promise<number | null> {
  try {
    const res = await fetch(`https://api.coinbase.com/v2/prices/${symbol}-USD/spot`, {
      signal: AbortSignal.timeout(4_000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as any;
    const n = Number(json?.data?.amount);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

interface EvmChainSpec {
  id: 'ETH' | 'BNB' | 'POL' | 'ARB' | 'OP' | 'BASE' | 'AVAX';
  name: string;
  nativeSymbol: 'ETH' | 'BNB' | 'POL' | 'AVAX';
  rpcUrl: string;
  explorerBase: string;
  usdt?: { address: string; decimals: number };
  usdc?: { address: string; decimals: number };
}

const EVM_CHAINS: EvmChainSpec[] = [
  {
    id: 'ETH',
    name: 'Ethereum',
    nativeSymbol: 'ETH',
    rpcUrl: 'https://ethereum-rpc.publicnode.com',
    explorerBase: 'https://etherscan.io/address/',
    usdt: { address: '0xdac17f958d2ee523a2206206994597c13d831ec7', decimals: 6 },
    usdc: { address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', decimals: 6 },
  },
  {
    id: 'BNB',
    name: 'BNB Smart Chain',
    nativeSymbol: 'BNB',
    rpcUrl: 'https://bsc-rpc.publicnode.com',
    explorerBase: 'https://bscscan.com/address/',
    usdt: { address: '0x55d398326f99059ff775485246999027b3197955', decimals: 18 },
    usdc: { address: '0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d', decimals: 18 },
  },
  {
    id: 'POL',
    name: 'Polygon',
    nativeSymbol: 'POL',
    rpcUrl: 'https://polygon-bor-rpc.publicnode.com',
    explorerBase: 'https://polygonscan.com/address/',
    usdt: { address: '0xc2132d05d31c914a87c6611c10748aeb04b58e8f', decimals: 6 },
    usdc: { address: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359', decimals: 6 },
  },
  {
    id: 'ARB',
    name: 'Arbitrum One',
    nativeSymbol: 'ETH',
    rpcUrl: 'https://arbitrum-one-rpc.publicnode.com',
    explorerBase: 'https://arbiscan.io/address/',
    usdt: { address: '0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9', decimals: 6 },
    usdc: { address: '0xaf88d065e77c8cc2239327c5edb3a432268e5831', decimals: 6 },
  },
  {
    id: 'OP',
    name: 'Optimism',
    nativeSymbol: 'ETH',
    rpcUrl: 'https://optimism-rpc.publicnode.com',
    explorerBase: 'https://optimistic.etherscan.io/address/',
    usdt: { address: '0x94b008aa00579c1307b0ef2c499ad98a8ce58e58', decimals: 6 },
    usdc: { address: '0x0b2c639c533813f4aa9d7837caf62653d097ff85', decimals: 6 },
  },
  {
    id: 'BASE',
    name: 'Base',
    nativeSymbol: 'ETH',
    rpcUrl: 'https://base-rpc.publicnode.com',
    explorerBase: 'https://basescan.org/address/',
    usdc: { address: '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913', decimals: 6 },
  },
  {
    id: 'AVAX',
    name: 'Avalanche C-Chain',
    nativeSymbol: 'AVAX',
    rpcUrl: 'https://avalanche-c-chain-rpc.publicnode.com',
    explorerBase: 'https://snowtrace.io/address/',
    usdt: { address: '0x9702230a8ea53601f5cd2dc00fdbc13d4df4a8c7', decimals: 6 },
    usdc: { address: '0xb97ef9ef8734c71904d8002f8b6bc66dd9c48a6e', decimals: 6 },
  },
];

function hexToFloat(hex: unknown, decimals: number): number {
  if (typeof hex !== 'string' || !hex.startsWith('0x') || hex === '0x') return 0;
  try {
    const val = BigInt(hex);
    if (val === 0n) return 0;
    const base = 10n ** BigInt(decimals);
    const whole = val / base;
    const frac = val % base;
    const fracStr = frac.toString().padStart(decimals, '0').slice(0, 6);
    return Number(`${whole.toString()}.${fracStr}`);
  } catch {
    return 0;
  }
}

async function probeEvmChain(spec: EvmChainSpec, address: string) {
  const paddedAddr = address.toLowerCase().replace(/^0x/, '').padStart(64, '0');
  const balanceOfData = `0x70a08231${paddedAddr}`;
  const batch: Array<Record<string, unknown>> = [
    { jsonrpc: '2.0', id: 1, method: 'eth_getBalance', params: [address, 'latest'] },
    { jsonrpc: '2.0', id: 2, method: 'eth_getTransactionCount', params: [address, 'latest'] },
    { jsonrpc: '2.0', id: 3, method: 'eth_getCode', params: [address, 'latest'] },
  ];
  if (spec.usdt) {
    batch.push({ jsonrpc: '2.0', id: 4, method: 'eth_call', params: [{ to: spec.usdt.address, data: balanceOfData }, 'latest'] });
  }
  if (spec.usdc) {
    batch.push({ jsonrpc: '2.0', id: 5, method: 'eth_call', params: [{ to: spec.usdc.address, data: balanceOfData }, 'latest'] });
  }

  try {
    const res = await fetch(spec.rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(batch),
      signal: AbortSignal.timeout(6_000),
    });
    if (!res.ok) return null;
    const results = (await res.json()) as Array<{ id: number; result?: string }>;
    if (!Array.isArray(results)) return null;
    const byId = new Map(results.map((r) => [r.id, r.result]));
    const nativeBalance = Number(hexToFloat(byId.get(1), 18).toFixed(6));
    const txCountHex = byId.get(2);
    const txCount = typeof txCountHex === 'string' && txCountHex.startsWith('0x') ? parseInt(txCountHex, 16) : 0;
    const code = byId.get(3);
    const isContract = typeof code === 'string' && code.length > 2 && code !== '0x';
    const usdtBalance = spec.usdt ? Number(hexToFloat(byId.get(4), spec.usdt.decimals).toFixed(2)) : 0;
    const usdcBalance = spec.usdc ? Number(hexToFloat(byId.get(5), spec.usdc.decimals).toFixed(2)) : 0;
    const active = nativeBalance > 0 || txCount > 0 || usdtBalance > 0 || usdcBalance > 0 || isContract;

    return {
      chain: spec.id,
      name: spec.name,
      native_symbol: spec.nativeSymbol,
      native_balance: nativeBalance,
      usdt_balance: usdtBalance,
      usdc_balance: usdcBalance,
      tx_count: Number.isFinite(txCount) ? txCount : 0,
      is_contract: isContract,
      active,
      explorer_url: `${spec.explorerBase}${address}`,
    };
  } catch {
    return null;
  }
}

function detectChain(addr: string): 'BTC' | 'EVM' | 'TRON' | 'LTC' | 'DOGE' | 'TON' | 'SOL' | 'UNKNOWN' {
  const v = addr.trim();
  if (/^0x[a-fA-F0-9]{40}$/.test(v)) return 'EVM';
  if (/^(bc1[a-zA-HJ-NP-Z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(v)) return 'BTC';
  if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(v)) return 'TRON';
  if (/^(ltc1[a-zA-HJ-NP-Z0-9]{25,62}|[LM][a-km-zA-HJ-NP-Z1-9]{26,33})$/.test(v)) return 'LTC';
  if (/^D[5-9A-HJ-NP-U][1-9A-HJ-NP-Za-km-z]{32}$/.test(v)) return 'DOGE';
  if (/^(?:EQ|UQ)[A-Za-z0-9_-]{46}$/.test(v)) return 'TON';
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v)) return 'SOL';
  return 'UNKNOWN';
}

export class CryptoBlockchainProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'crypto-blockchain',
    displayName: 'Crypto Explorer (Multi-Chain EVM: ETH/BNB/POL/ARB/OP/BASE/AVAX + BTC/TRON/SOL/TON/LTC/DOGE)',
    description: 'Auto-detect active EVM chains (Ethereum, BNB Smart Chain, Polygon, Arbitrum, Optimism, Base, Avalanche) with native + USDT/USDC balances, smart contract detection, plus BTC, TRON, Solana, TON, LTC, and DOGE',
    supports: [EntityKind.CRYPTO_WALLET],
    requiresApiKey: false,
    freeTier: 'Public multi-chain RPC & explorer APIs (no API key)',
    homepage: 'https://blockstream.info',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult<any>> {
    const address = ctx.value.trim();
    const chain = detectChain(address);
    const knownTag = KNOWN_WALLET_LABELS[address.toLowerCase()];

    const tagSignals = knownTag
      ? [{
          type: knownTag.category === 'sanctioned' ? 'ofac_sanctioned_wallet' : 'known_wallet_label',
          severity: knownTag.category === 'sanctioned' ? ('CRITICAL' as const) : ('INFO' as const),
          score: knownTag.category === 'sanctioned' ? 10 : 1,
          description: `Public Attribution Tag: ${knownTag.label}`,
        }]
      : [];

    if (chain === 'BTC') {
      const [infoRes, txsRes, btcUsd] = await Promise.all([
        fetch(`https://blockstream.info/api/address/${encodeURIComponent(address)}`, { signal: AbortSignal.timeout(10_000) }),
        fetch(`https://blockstream.info/api/address/${encodeURIComponent(address)}/txs`, { signal: AbortSignal.timeout(10_000) }),
        fetchUsdSpot('BTC'),
      ]);
      if (!infoRes.ok) throw new Error(`Blockstream returned HTTP ${infoRes.status}`);
      const info = (await infoRes.json()) as any;
      const txs = txsRes.ok ? ((await txsRes.json()) as any[]) : [];

      const funded = (info.chain_stats?.funded_txo_sum ?? 0) / 1e8;
      const spent = (info.chain_stats?.spent_txo_sum ?? 0) / 1e8;
      const balanceBtc = Number((funded - spent).toFixed(8));
      const txCount = (info.chain_stats?.tx_count ?? 0) + (info.mempool_stats?.tx_count ?? 0);

      const counterparties = new Map<string, string>();
      for (const tx of txs.slice(0, 8)) {
        const isSender = (tx.vin ?? []).some((v: any) => v.prevout?.scriptpubkey_address === address);
        for (const vout of tx.vout ?? []) {
          const a = vout.scriptpubkey_address;
          if (a && a !== address && counterparties.size < 6) {
            counterparties.set(a, isSender ? 'sent_btc_to' : 'received_btc_from');
          }
        }
      }

      return {
        data: {
          network: 'Bitcoin (BTC)',
          address,
          attribution_tag: knownTag?.label,
          balance_btc: balanceBtc,
          balance_usd: btcUsd ? Number((balanceBtc * btcUsd).toFixed(2)) : undefined,
          total_received_btc: Number(funded.toFixed(8)),
          total_spent_btc: Number(spent.toFixed(8)),
          tx_count: txCount,
          counterparties_sampled: counterparties.size,
          recent_txids: txs.slice(0, 5).map((t) => t.txid),
          explorer_url: `https://blockstream.info/address/${address}`,
        },
        relatedEntities: Array.from(counterparties.entries()).map(([cp, relation]) => ({
          kind: EntityKind.CRYPTO_WALLET,
          value: cp,
          relation,
          confidence: 0.9,
        })),
        riskSignals: [
          ...tagSignals,
          ...(txCount > 0 ? [{
            type: 'crypto_activity',
            severity: balanceBtc >= 1 ? ('MEDIUM' as const) : ('INFO' as const),
            score: balanceBtc >= 1 ? 5 : 1,
            description: `Bitcoin wallet active: ${txCount} txs, balance ${balanceBtc} BTC${btcUsd ? ` (~$${(balanceBtc * btcUsd).toFixed(0)})` : ''}`,
          }] : []),
        ],
      };
    }

    if (chain === 'EVM') {
      // Probe all 7 major EVM chains in parallel + Ethplorer + USD spot prices
      const [chainProbes, ethSpot, bnbSpot, polSpot, avaxSpot, infoRes, txRes] = await Promise.all([
        Promise.all(EVM_CHAINS.map((spec) => probeEvmChain(spec, address))),
        fetchUsdSpot('ETH'),
        fetchUsdSpot('BNB'),
        fetchUsdSpot('POL').then((p) => p ?? fetchUsdSpot('MATIC')),
        fetchUsdSpot('AVAX'),
        fetch(`https://api.ethplorer.io/getAddressInfo/${encodeURIComponent(address)}?apiKey=freekey`, {
          signal: AbortSignal.timeout(8_000),
        }).catch(() => null),
        fetch(`https://api.ethplorer.io/getAddressTransactions/${encodeURIComponent(address)}?apiKey=freekey&limit=8`, {
          signal: AbortSignal.timeout(8_000),
        }).catch(() => null),
      ]);

      const spotBySymbol: Record<string, number> = {
        ETH: ethSpot ?? 0,
        BNB: bnbSpot ?? 0,
        POL: polSpot ?? 0,
        AVAX: avaxSpot ?? 0,
      };

      const info = infoRes?.ok ? ((await infoRes.json()) as any) : null;
      const txs = txRes?.ok ? ((await txRes.json()) as any[]) : [];

      const evmResults = chainProbes
        .filter((r): r is NonNullable<typeof r> => r !== null)
        .map((r) => {
          const spot = spotBySymbol[r.native_symbol] || 0;
          const nativeUsd = Number((r.native_balance * spot).toFixed(2));
          const totalUsd = Number((nativeUsd + r.usdt_balance + r.usdc_balance).toFixed(2));
          return { ...r, native_usd: nativeUsd, total_usd: totalUsd };
        });

      const activeEvm = evmResults
        .filter((r) => r.active)
        .sort((a, b) => b.total_usd - a.total_usd || b.tx_count - a.tx_count);

      const primary = activeEvm[0] ?? evmResults[0] ?? null;
      const totalPortfolioUsd = Number(evmResults.reduce((sum, r) => sum + r.total_usd, 0).toFixed(2));
      const totalTxs = evmResults.reduce((sum, r) => sum + r.tx_count, 0);
      const anyContract = activeEvm.some((r) => r.is_contract);

      const ethTokens = (info?.tokens ?? []).slice(0, 10).map((t: any) => {
        const decimals = Number(t.tokenInfo?.decimals ?? 18);
        const bal = t.rawBalance ? Number(t.rawBalance) / Math.pow(10, decimals) : t.balance ?? 0;
        return `${t.tokenInfo?.symbol || 'TOKEN'}: ${Number(bal).toFixed(4)}`;
      });

      const counterparties = new Map<string, string>();
      const addrLow = address.toLowerCase();
      if (Array.isArray(txs)) {
        for (const tx of txs) {
          const from = String(tx.from || '').toLowerCase();
          const to = String(tx.to || '').toLowerCase();
          if (from === addrLow && to && to !== addrLow && counterparties.size < 6) {
            counterparties.set(tx.to, 'sent_eth_to');
          } else if (to === addrLow && from && from !== addrLow && counterparties.size < 6) {
            counterparties.set(tx.from, 'received_eth_from');
          }
        }
      }

      const activeChainIds = activeEvm.map((c) => c.chain);
      const evmSummary: Record<string, string> = {};
      for (const c of activeEvm) {
        const parts = [`${c.native_balance} ${c.native_symbol}`];
        if (c.usdt_balance > 0) parts.push(`${c.usdt_balance} USDT`);
        if (c.usdc_balance > 0) parts.push(`${c.usdc_balance} USDC`);
        parts.push(`${c.tx_count} txs`);
        if (c.is_contract) parts.push('CONTRACT');
        if (c.total_usd > 0) parts.push(`~$${c.total_usd}`);
        evmSummary[c.name] = parts.join(' · ');
      }

      return {
        data: {
          network: primary ? `${primary.name} (${primary.chain})` : 'EVM Multi-Chain',
          primary_chain: primary?.chain ?? 'ETH',
          active_chains: activeChainIds,
          chains_scanned: EVM_CHAINS.length,
          address,
          address_type: anyContract ? 'Smart Contract' : 'EOA Wallet',
          attribution_tag: knownTag?.label,
          total_portfolio_usd: totalPortfolioUsd,
          total_tx_count: totalTxs,
          active_chain_balances: evmSummary,
          eth_erc20_tokens: ethTokens.length ? ethTokens : undefined,
          counterparties_sampled: counterparties.size,
          explorer_url: primary?.explorer_url ?? `https://etherscan.io/address/${address}`,
          all_explorers: activeEvm.map((c) => `${c.chain}: ${c.explorer_url}`),
        },
        relatedEntities: Array.from(counterparties.entries()).map(([cp, relation]) => ({
          kind: EntityKind.CRYPTO_WALLET,
          value: cp,
          relation,
          confidence: 0.9,
        })),
        riskSignals: [
          ...tagSignals,
          ...(anyContract
            ? [{
                type: 'evm_smart_contract',
                severity: 'INFO' as const,
                score: 1,
                description: `Smart contract detected on: ${activeEvm.filter((c) => c.is_contract).map((c) => c.name).join(', ')}`,
              }]
            : []),
          ...(activeEvm.length > 0
            ? [{
                type: 'crypto_activity',
                severity: totalPortfolioUsd >= 10_000 ? ('MEDIUM' as const) : ('INFO' as const),
                score: totalPortfolioUsd >= 10_000 ? 5 : 1,
                description: `Active on ${activeChainIds.join(', ')}: ${totalTxs} txs, ~$${totalPortfolioUsd} USD total`,
              }]
            : []),
        ],
      };
    }

    if (chain === 'TON') {
      const [infoRes, tonUsd] = await Promise.all([
        fetch(`https://toncenter.com/api/v2/getAddressInformation?address=${encodeURIComponent(address)}`, {
          signal: AbortSignal.timeout(10_000),
        }),
        fetchUsdSpot('TON'),
      ]);
      if (!infoRes.ok) throw new Error(`Toncenter returned HTTP ${infoRes.status}`);
      const payload = (await infoRes.json()) as any;
      const result = payload?.result ?? {};
      const balanceTon = Number((Number(result.balance ?? 0) / 1e9).toFixed(4));
      return {
        data: {
          network: 'TON (The Open Network)',
          primary_chain: 'TON',
          active_chains: balanceTon > 0 || result.state === 'active' ? ['TON'] : [],
          address,
          state: result.state ?? 'unknown',
          balance_ton: balanceTon,
          balance_usd: tonUsd ? Number((balanceTon * tonUsd).toFixed(2)) : undefined,
          explorer_url: `https://tonviewer.com/${address}`,
        },
        riskSignals: [
          ...tagSignals,
          ...(balanceTon > 0 || result.state === 'active'
            ? [{
                type: 'crypto_activity',
                severity: 'INFO' as const,
                score: 1,
                description: `TON wallet ${result.state || 'active'}: ${balanceTon} TON${tonUsd ? ` (~$${(balanceTon * tonUsd).toFixed(0)})` : ''}`,
              }]
            : []),
        ],
      };
    }

    if (chain === 'TRON') {
      const [infoRes, txRes] = await Promise.all([
        fetch(`https://apilist.tronscanapi.com/api/accountv2?address=${encodeURIComponent(address)}`, {
          signal: AbortSignal.timeout(10_000),
        }),
        fetch(`https://apilist.tronscanapi.com/api/transaction?sort=-timestamp&limit=8&address=${encodeURIComponent(address)}`, {
          signal: AbortSignal.timeout(10_000),
        }).catch(() => null),
      ]);
      if (!infoRes.ok) throw new Error(`TronScan returned HTTP ${infoRes.status}`);
      const info = (await infoRes.json()) as any;
      const txPayload = txRes?.ok ? ((await txRes.json()) as any) : null;
      const trxBalance = Number(((info.balance ?? 0) / 1e6).toFixed(4));
      const txCount = info.totalTransactionCount ?? 0;
      const tokens = (info.withPriceTokens ?? []).slice(0, 8).map((t: any) => {
        const dec = Number(t.tokenDecimal ?? 6);
        const bal = Number(t.balance ?? 0) / Math.pow(10, dec);
        return `${t.tokenAbbr || t.tokenName}: ${bal.toFixed(2)}`;
      });

      const counterparties = new Map<string, string>();
      for (const tx of (txPayload?.data ?? []).slice(0, 8)) {
        const from = tx.ownerAddress;
        const to = tx.toAddress;
        if (from === address && to && to !== address && counterparties.size < 6) {
          counterparties.set(to, 'sent_trx_to');
        } else if (to === address && from && from !== address && counterparties.size < 6) {
          counterparties.set(from, 'received_trx_from');
        }
      }

      return {
        data: {
          network: 'TRON (TRX)',
          address,
          balance_trx: trxBalance,
          tx_count: txCount,
          tokens,
          counterparties_sampled: counterparties.size,
          explorer_url: `https://tronscan.org/#/address/${address}`,
        },
        relatedEntities: Array.from(counterparties.entries()).map(([cp, relation]) => ({
          kind: EntityKind.CRYPTO_WALLET,
          value: cp,
          relation,
          confidence: 0.9,
        })),
        riskSignals: txCount > 0 ? [{
          type: 'crypto_activity',
          severity: 'INFO' as const,
          score: 2,
          description: `TRON wallet active: ${txCount} txs, ${trxBalance} TRX`,
        }] : [],
      };
    }

    if (chain === 'SOL') {
      const rpcUrl = 'https://api.mainnet-beta.solana.com';
      const [balRes, sigRes] = await Promise.all([
        fetch(rpcUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [address] }),
          signal: AbortSignal.timeout(10_000),
        }),
        fetch(rpcUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'getSignaturesForAddress', params: [address, { limit: 8 }] }),
          signal: AbortSignal.timeout(10_000),
        }),
      ]);
      if (!balRes.ok) throw new Error(`Solana RPC returned HTTP ${balRes.status}`);
      const balJson = (await balRes.json()) as any;
      const sigJson = sigRes.ok ? ((await sigRes.json()) as any) : null;
      const solBalance = Number(((balJson.result?.value ?? 0) / 1e9).toFixed(6));
      const sigs = Array.isArray(sigJson?.result) ? sigJson.result : [];

      return {
        data: {
          network: 'Solana (SOL)',
          address,
          balance_sol: solBalance,
          recent_signatures_count: sigs.length,
          recent_signatures: sigs.slice(0, 5).map((s: any) => s.signature),
          explorer_url: `https://solscan.io/account/${address}`,
        },
        riskSignals: sigs.length > 0 ? [{
          type: 'crypto_activity',
          severity: solBalance >= 50 ? ('MEDIUM' as const) : ('INFO' as const),
          score: solBalance >= 50 ? 5 : 1,
          description: `Solana wallet active: ${solBalance} SOL (${sigs.length} recent signatures)`,
        }] : [],
      };
    }

    if (chain === 'LTC' || chain === 'DOGE') {
      const coin = chain.toLowerCase();
      const res = await fetch(
        `https://api.blockcypher.com/v1/${coin}/main/addrs/${encodeURIComponent(address)}/balance`,
        { signal: AbortSignal.timeout(10_000) },
      );
      if (!res.ok) throw new Error(`BlockCypher (${chain}) returned HTTP ${res.status}`);
      const info = (await res.json()) as any;
      const balance = Number(((info.final_balance ?? 0) / 1e8).toFixed(6));
      const received = Number(((info.total_received ?? 0) / 1e8).toFixed(6));
      const sent = Number(((info.total_sent ?? 0) / 1e8).toFixed(6));
      const txCount = info.final_n_tx ?? info.n_tx ?? 0;

      return {
        data: {
          network: chain === 'LTC' ? 'Litecoin (LTC)' : 'Dogecoin (DOGE)',
          address,
          balance,
          total_received: received,
          total_sent: sent,
          tx_count: txCount,
          explorer_url: `https://live.blockcypher.com/${coin}/address/${address}/`,
        },
        riskSignals: txCount > 0 ? [{
          type: 'crypto_activity',
          severity: 'INFO' as const,
          score: 2,
          description: `${chain} wallet active: ${txCount} txs, balance ${balance} ${chain}`,
        }] : [],
      };
    }

    return {
      data: {
        network: 'Unknown',
        address,
        note: 'Supported formats: BTC (1/3/bc1), ETH (0x...), TRON (T...), SOL (base58), LTC (L/M/ltc1), DOGE (D...)',
      },
    };
  }
}
