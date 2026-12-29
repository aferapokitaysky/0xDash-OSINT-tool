'use client';

import React from 'react';
import type { ProviderResult } from '@/lib/api';

export type CryptoNetworkId =
  | 'btc'
  | 'eth'
  | 'bnb'
  | 'pol'
  | 'arb'
  | 'op'
  | 'base'
  | 'avax'
  | 'evm'
  | 'trx'
  | 'sol'
  | 'ltc'
  | 'doge'
  | 'dash'
  | 'bch'
  | 'ton'
  | 'ens';

export interface CryptoNetworkInfo {
  id: CryptoNetworkId;
  symbol: string;
  name: string;
  color: string;
  bgClass: string;
  explorerUrl?: (addr: string) => string;
  explorerLabel?: string;
}

export const CRYPTO_NETWORKS: Record<CryptoNetworkId, CryptoNetworkInfo> = {
  btc: {
    id: 'btc',
    symbol: 'BTC',
    name: 'Bitcoin',
    color: '#F7931A',
    bgClass: 'border-[#F7931A]/35 bg-[#F7931A]/15 text-[#FBB040]',
    explorerLabel: 'Mempool.space',
    explorerUrl: (a) => `https://mempool.space/address/${encodeURIComponent(a)}`,
  },
  eth: {
    id: 'eth',
    symbol: 'ETH',
    name: 'Ethereum',
    color: '#627EEA',
    bgClass: 'border-[#627EEA]/35 bg-[#627EEA]/15 text-[#8FA8FF]',
    explorerLabel: 'Etherscan',
    explorerUrl: (a) => `https://etherscan.io/address/${encodeURIComponent(a)}`,
  },
  bnb: {
    id: 'bnb',
    symbol: 'BNB',
    name: 'BNB Smart Chain',
    color: '#F3BA2F',
    bgClass: 'border-[#F3BA2F]/40 bg-[#F3BA2F]/15 text-[#F8D062]',
    explorerLabel: 'BscScan',
    explorerUrl: (a) => `https://bscscan.com/address/${encodeURIComponent(a)}`,
  },
  pol: {
    id: 'pol',
    symbol: 'POL',
    name: 'Polygon',
    color: '#8247E5',
    bgClass: 'border-[#8247E5]/40 bg-[#8247E5]/15 text-[#B48BFF]',
    explorerLabel: 'PolygonScan',
    explorerUrl: (a) => `https://polygonscan.com/address/${encodeURIComponent(a)}`,
  },
  arb: {
    id: 'arb',
    symbol: 'ARB',
    name: 'Arbitrum',
    color: '#28A0F0',
    bgClass: 'border-[#28A0F0]/40 bg-[#28A0F0]/15 text-[#75C4FF]',
    explorerLabel: 'Arbiscan',
    explorerUrl: (a) => `https://arbiscan.io/address/${encodeURIComponent(a)}`,
  },
  op: {
    id: 'op',
    symbol: 'OP',
    name: 'Optimism',
    color: '#FF0420',
    bgClass: 'border-[#FF0420]/35 bg-[#FF0420]/15 text-[#FF6B7B]',
    explorerLabel: 'OP Etherscan',
    explorerUrl: (a) => `https://optimistic.etherscan.io/address/${encodeURIComponent(a)}`,
  },
  base: {
    id: 'base',
    symbol: 'BASE',
    name: 'Base',
    color: '#0052FF',
    bgClass: 'border-[#0052FF]/40 bg-[#0052FF]/15 text-[#6FA0FF]',
    explorerLabel: 'BaseScan',
    explorerUrl: (a) => `https://basescan.org/address/${encodeURIComponent(a)}`,
  },
  avax: {
    id: 'avax',
    symbol: 'AVAX',
    name: 'Avalanche',
    color: '#E84142',
    bgClass: 'border-[#E84142]/40 bg-[#E84142]/15 text-[#FF7E7F]',
    explorerLabel: 'Snowtrace',
    explorerUrl: (a) => `https://snowtrace.io/address/${encodeURIComponent(a)}`,
  },
  evm: {
    id: 'evm',
    symbol: 'EVM',
    name: 'EVM (ETH / BNB / POL / ARB / BASE)',
    color: '#6c8cd5',
    bgClass: 'border-[#6c8cd5]/35 bg-[#6c8cd5]/15 text-[#98aee2]',
    explorerLabel: 'DeBank',
    explorerUrl: (a) => `https://debank.com/profile/${encodeURIComponent(a)}`,
  },
  trx: {
    id: 'trx',
    symbol: 'TRX',
    name: 'TRON',
    color: '#FF0013',
    bgClass: 'border-[#FF0013]/35 bg-[#FF0013]/15 text-[#FF6B75]',
    explorerLabel: 'TronScan',
    explorerUrl: (a) => `https://tronscan.org/#/address/${encodeURIComponent(a)}`,
  },
  sol: {
    id: 'sol',
    symbol: 'SOL',
    name: 'Solana',
    color: '#14F195',
    bgClass: 'border-[#14F195]/30 bg-[#9945FF]/15 text-[#67F7B8]',
    explorerLabel: 'Solscan',
    explorerUrl: (a) => `https://solscan.io/account/${encodeURIComponent(a)}`,
  },
  ltc: {
    id: 'ltc',
    symbol: 'LTC',
    name: 'Litecoin',
    color: '#345D9D',
    bgClass: 'border-[#345D9D]/40 bg-[#345D9D]/20 text-[#93B8F5]',
    explorerLabel: 'Blockchair LTC',
    explorerUrl: (a) => `https://blockchair.com/litecoin/address/${encodeURIComponent(a)}`,
  },
  doge: {
    id: 'doge',
    symbol: 'DOGE',
    name: 'Dogecoin',
    color: '#C2A633',
    bgClass: 'border-[#C2A633]/40 bg-[#C2A633]/15 text-[#E8CF6A]',
    explorerLabel: 'Blockchair DOGE',
    explorerUrl: (a) => `https://blockchair.com/dogecoin/address/${encodeURIComponent(a)}`,
  },
  dash: {
    id: 'dash', symbol: 'DASH', name: 'Dash', color: '#008DE4',
    bgClass: 'border-[#008DE4]/40 bg-[#008DE4]/15 text-[#7ACDFF]',
    explorerLabel: 'Dash Blockbook',
    explorerUrl: (a) => `https://blockbook.dash.zelcore.io/address/${encodeURIComponent(a)}`,
  },
  bch: {
    id: 'bch', symbol: 'BCH', name: 'Bitcoin Cash', color: '#8DC351',
    bgClass: 'border-[#8DC351]/40 bg-[#8DC351]/15 text-[#B6E782]',
    explorerLabel: 'Bitcoin Cash Blockbook',
    explorerUrl: (a) => `https://blockbook.bch.zelcore.io/address/${encodeURIComponent(a)}`,
  },
  ton: {
    id: 'ton',
    symbol: 'TON',
    name: 'TON',
    color: '#0098EA',
    bgClass: 'border-[#0098EA]/35 bg-[#0098EA]/15 text-[#5CC8FF]',
    explorerLabel: 'Tonviewer',
    explorerUrl: (a) => `https://tonviewer.com/${encodeURIComponent(a)}`,
  },
  ens: {
    id: 'ens',
    symbol: 'ENS',
    name: 'ENS',
    color: '#5298FF',
    bgClass: 'border-[#5298FF]/35 bg-[#5298FF]/15 text-[#8FC0FF]',
    explorerLabel: 'Etherscan',
    explorerUrl: (a) => `https://etherscan.io/address/${encodeURIComponent(a)}`,
  },
};

function mapChainCode(code: string): CryptoNetworkInfo | null {
  const c = code.trim().toLowerCase();
  if (c === 'eth' || c === 'ethereum') return CRYPTO_NETWORKS.eth;
  if (c === 'bnb' || c === 'bsc') return CRYPTO_NETWORKS.bnb;
  if (c === 'pol' || c === 'matic' || c === 'polygon') return CRYPTO_NETWORKS.pol;
  if (c === 'arb' || c === 'arbitrum') return CRYPTO_NETWORKS.arb;
  if (c === 'op' || c === 'optimism') return CRYPTO_NETWORKS.op;
  if (c === 'base') return CRYPTO_NETWORKS.base;
  if (c === 'avax' || c === 'avalanche') return CRYPTO_NETWORKS.avax;
  if (c === 'btc' || c === 'bitcoin') return CRYPTO_NETWORKS.btc;
  if (c === 'trx' || c === 'tron') return CRYPTO_NETWORKS.trx;
  if (c === 'sol' || c === 'solana') return CRYPTO_NETWORKS.sol;
  if (c === 'ltc' || c === 'litecoin') return CRYPTO_NETWORKS.ltc;
  if (c === 'doge' || c === 'dogecoin') return CRYPTO_NETWORKS.doge;
  if (c === 'dash') return CRYPTO_NETWORKS.dash;
  if (c === 'bch' || c === 'bitcoin cash') return CRYPTO_NETWORKS.bch;
  if (c === 'ton') return CRYPTO_NETWORKS.ton;
  return null;
}

export function detectCryptoNetwork(raw: string): CryptoNetworkInfo | null {
  const v = (raw || '').trim();
  if (!v) return null;
  if (/\.eth$/i.test(v)) return CRYPTO_NETWORKS.ens;
  if (/^0x[a-fA-F0-9]{40}$/.test(v)) return CRYPTO_NETWORKS.evm;
  if (/^(?:bc1[a-z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(v)) return CRYPTO_NETWORKS.btc;
  if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(v)) return CRYPTO_NETWORKS.trx;
  if (/^(?:ltc1[a-z0-9]{25,62}|[LM][a-km-zA-HJ-NP-Z1-9]{26,33})$/.test(v)) return CRYPTO_NETWORKS.ltc;
  if (/^D[5-9A-HJ-NP-U][1-9A-HJ-NP-Za-km-z]{32}$/.test(v)) return CRYPTO_NETWORKS.doge;
  if (/^bitcoincash:[qp][ac-hj-np-z02-9]{41,61}$/.test(v)) return CRYPTO_NETWORKS.bch;
  if (/^[X79A][1-9A-HJ-NP-Za-km-z]{33}$/.test(v)) return null;
  if (/^(?:EQ|UQ)[A-Za-z0-9_-]{46}$/.test(v)) return CRYPTO_NETWORKS.ton;
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v) && /[0-9]/.test(v) && /[a-z]/.test(v) && /[A-Z]/.test(v)) {
    return CRYPTO_NETWORKS.sol;
  }
  return null;
}

/**
 * Resolves the real active network(s) for a wallet card using live `crypto-blockchain`
 * provider results when available (e.g. detects BNB Smart Chain vs Ethereum vs Polygon
 * on identical `0x...` EVM addresses), falling back to format-based detection before scan.
 */
export function resolveNodeCryptoNetworks(
  value: string,
  results?: ProviderResult[],
): { primary: CryptoNetworkInfo | null; active: CryptoNetworkInfo[] } {
  const cryptoRes = results?.find((r) => r.provider === 'crypto-blockchain' && r.status === 'OK' && r.data && typeof r.data === 'object');
  if (cryptoRes) {
    const data = cryptoRes.data as Record<string, unknown>;
    const activeCodes = Array.isArray(data.active_chains) ? (data.active_chains as string[]) : [];
    const activeNets = activeCodes
      .map(mapChainCode)
      .filter((n): n is CryptoNetworkInfo => n !== null);
    if (activeNets.length > 0) {
      return { primary: activeNets[0], active: activeNets };
    }
    if (typeof data.primary_chain === 'string') {
      const prim = mapChainCode(data.primary_chain);
      if (prim) return { primary: prim, active: [prim] };
    }
  }
  const fallback = detectCryptoNetwork(value);
  return { primary: fallback, active: fallback ? [fallback] : [] };
}

export function CryptoLogo({ network, size = 16 }: { network: CryptoNetworkId; size?: number }) {
  switch (network) {
    case 'btc':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className="shrink-0" aria-label="Bitcoin">
          <circle cx="16" cy="16" r="16" fill="#F7931A" />
          <path
            d="M22.5 14.1c.3-2-1.2-3.1-3.3-3.8l.7-2.7-1.7-.4-.7 2.6c-.4-.1-.9-.2-1.3-.3l.7-2.6-1.7-.4-.7 2.7c-.4-.1-.7-.2-1.1-.3l-2.3-.6-.4 1.8s1.2.3 1.2.3c.7.2.8.6.8 1l-.8 3.2c0 .1.1.1.2.1h-.2l-1.1 4.5c-.1.2-.3.5-.8.4 0 0-1.2-.3-1.2-.3l-.8 1.9 2.2.5c.4.1.8.2 1.2.3l-.7 2.8 1.7.4.7-2.7c.5.1.9.2 1.3.3l-.7 2.7 1.7.4.7-2.8c2.9.5 5 .3 5.9-2.3.7-2.1 0-3.3-1.5-4.1 1.1-.3 1.9-1 2.1-2.5zm-3.8 5.3c-.5 2.1-4 1-5.1.7l.9-3.6c1.1.3 4.8.8 4.2 2.9zm.5-5.3c-.5 1.9-3.4.9-4.3.7l.8-3.3c1 .2 4 .7 3.5 2.6z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'eth':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className="shrink-0" aria-label="Ethereum">
          <circle cx="16" cy="16" r="16" fill="#627EEA" />
          <path d="M16.498 4v8.87l7.497 3.35L16.498 4z" fill="#FFFFFF" fillOpacity="0.65" />
          <path d="M16.498 4L9 16.22l7.498-3.35V4z" fill="#FFFFFF" />
          <path d="M16.498 21.968v6.027L24 17.616l-7.502 4.352z" fill="#FFFFFF" fillOpacity="0.65" />
          <path d="M16.498 27.995v-6.028L9 17.616l7.498 10.379z" fill="#FFFFFF" />
          <path d="M16.498 20.573l7.497-4.353-7.497-3.348v7.701z" fill="#FFFFFF" fillOpacity="0.25" />
          <path d="M9 16.22l7.498 4.353v-7.701L9 16.22z" fill="#FFFFFF" fillOpacity="0.6" />
        </svg>
      );
    case 'bnb':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className="shrink-0" aria-label="BNB Smart Chain">
          <circle cx="16" cy="16" r="16" fill="#F3BA2F" />
          <path
            d="M12.116 14.404L16 10.52l3.886 3.886 2.26-2.26L16 6l-6.144 6.144 2.26 2.26zM6 16l2.26-2.26L10.52 16l-2.26 2.26L6 16zm6.116 1.596L16 21.48l3.886-3.886 2.26 2.259L16 26l-6.144-6.144 2.26-2.26zm9.364-1.596L23.74 13.74 26 16l-2.26 2.26L21.48 16zm-3.188 0L16 13.708 13.708 16 16 18.292 18.292 16z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'pol':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className="shrink-0" aria-label="Polygon">
          <circle cx="16" cy="16" r="16" fill="#8247E5" />
          <path
            d="M21.2 12.6c-.4-.2-.9-.2-1.3 0l-3.1 1.8-2.1 1.2-3.1 1.8c-.4.2-.9.2-1.3 0l-2.4-1.4c-.4-.2-.6-.7-.6-1.1v-2.8c0-.5.2-.9.6-1.1l2.4-1.4c.4-.2.9-.2 1.3 0l2.4 1.4c.4.2.6.7.6 1.1v1.8l2.1-1.2v-1.8c0-.5-.2-.9-.6-1.1l-4.5-2.6c-.4-.2-.9-.2-1.3 0l-4.5 2.6c-.4.2-.6.7-.6 1.1v5.2c0 .5.2.9.6 1.1l4.5 2.6c.4.2.9.2 1.3 0l3.1-1.8 2.1-1.2 3.1-1.8c.4-.2.9-.2 1.3 0l2.4 1.4c.4.2.6.7.6 1.1v2.8c0 .5-.2.9-.6 1.1l-2.4 1.4c-.4.2-.9.2-1.3 0l-2.4-1.4c-.4-.2-.6-.7-.6-1.1v-1.8l-2.1 1.2v1.8c0 .5.2.9.6 1.1l4.5 2.6c.4.2.9.2 1.3 0l4.5-2.6c.4-.2.6-.7.6-1.1v-5.2c0-.5-.2-.9-.6-1.1l-4.5-2.6z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'arb':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className="shrink-0" aria-label="Arbitrum">
          <circle cx="16" cy="16" r="16" fill="#213147" />
          <path d="M16 6l8.5 4.9v9.8L16 25.6l-8.5-4.9v-9.8L16 6z" stroke="#28A0F0" strokeWidth="2.2" />
          <path d="M13 22l4.5-11h2.4l-4.5 11H13zm5.2 0l2.5-6.2 1.6 3.8-1 2.4h-3.1z" fill="#FFFFFF" />
        </svg>
      );
    case 'op':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className="shrink-0" aria-label="Optimism">
          <circle cx="16" cy="16" r="16" fill="#FF0420" />
          <text x="16" y="20.5" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="800" fontFamily="sans-serif">
            OP
          </text>
        </svg>
      );
    case 'base':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className="shrink-0" aria-label="Base">
          <circle cx="16" cy="16" r="16" fill="#0052FF" />
          <path d="M16 24a8 8 0 1 0 0-16 8 8 0 0 0-7.9 6.8H19v2.4H8.1A8 8 0 0 0 16 24z" fill="#FFFFFF" />
        </svg>
      );
    case 'avax':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className="shrink-0" aria-label="Avalanche">
          <circle cx="16" cy="16" r="16" fill="#E84142" />
          <path d="M11.6 22.5H8.2c-.7 0-1.1-.7-.7-1.3l7.8-13.5c.4-.6 1.2-.6 1.6 0l1.9 3.3c.3.5.3 1.1 0 1.6l-5.7 9.9h-1.5zm12.2 0h-4.5c-.7 0-1.1-.7-.7-1.3l2.2-3.9c.4-.6 1.2-.6 1.6 0l2.2 3.9c.3.6-.1 1.3-.8 1.3z" fill="#FFFFFF" />
        </svg>
      );
    case 'evm':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className="shrink-0" aria-label="EVM Multi-Chain">
          <circle cx="16" cy="16" r="16" fill="#27314A" />
          <path d="M16 5.5l6.5 10.7L16 20l-6.5-3.8L16 5.5z" fill="#98AEE2" />
          <path d="M16 22l6.5-3.8L16 26.5l-6.5-8.3L16 22z" fill="#6C8CD5" />
        </svg>
      );
    case 'trx':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className="shrink-0" aria-label="TRON">
          <circle cx="16" cy="16" r="16" fill="#FF0013" />
          <path
            d="M7.5 8.5l17.3 3.1-9.4 12.6L7.5 8.5zm2.4 1.8l5.4 10.6 1.5-8.1-6.9-2.5zm8.2 2.9l-1.3 6.8 6.3-8.4-5 1.6zm-6.1-3.1l6.1 2.2 4.2-1.4-10.3-.8z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'sol':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className="shrink-0" aria-label="Solana">
          <defs>
            <linearGradient id="sol-grad" x1="6" y1="26" x2="26" y2="6" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#9945FF" />
              <stop offset="100%" stopColor="#14F195" />
            </linearGradient>
          </defs>
          <circle cx="16" cy="16" r="16" fill="#13141B" />
          <path d="M9.6 20.5c.2-.2.5-.3.8-.3h14c.5 0 .8.6.4 1l-2.4 2.4c-.2.2-.5.3-.8.3h-14c-.5 0-.8-.6-.4-1l2.4-2.4z" fill="url(#sol-grad)" />
          <path d="M9.6 8.4c.2-.2.5-.3.8-.3h14c.5 0 .8.6.4 1l-2.4 2.4c-.2.2-.5.3-.8.3h-14c-.5 0-.8-.6-.4-1l2.4-2.4z" fill="url(#sol-grad)" />
          <path d="M22.4 14.4c-.2-.2-.5-.3-.8-.3h-14c-.5 0-.8.6-.4 1l2.4 2.4c.2.2.5.3.8.3h14c.5 0 .8-.6.4-1l-2.4-2.4z" fill="url(#sol-grad)" />
        </svg>
      );
    case 'ltc':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className="shrink-0" aria-label="Litecoin">
          <circle cx="16" cy="16" r="16" fill="#345D9D" />
          <path d="M13.6 8.5h3.5l-1.9 7 2.5-.9-.6 2.3-2.5.9-.9 3.4h7.8l-.8 3H9.3l1.7-6.3-2 .7.6-2.3 2-.7 2-7.1z" fill="#FFFFFF" />
        </svg>
      );
    case 'doge':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className="shrink-0" aria-label="Dogecoin">
          <circle cx="16" cy="16" r="16" fill="#C2A633" />
          <path d="M11 8.5h5.2c4.5 0 7.3 2.8 7.3 7.5s-2.8 7.5-7.3 7.5H11V17.4H9v-2.6h2V8.5zm3.2 2.9v3.4h3.5v2.6h-3.5v3.2h2c2.5 0 4-1.5 4-4.6s-1.5-4.6-4-4.6h-2z" fill="#FFFFFF" />
        </svg>
      );
    case 'dash':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className="shrink-0" aria-label="Dash">
          <circle cx="16" cy="16" r="16" fill="#008DE4" />
          <text x="16" y="22" textAnchor="middle" fontSize="18" fontWeight="bold" fill="white">D</text>
        </svg>
      );
    case 'bch':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className="shrink-0" aria-label="Bitcoin Cash">
          <circle cx="16" cy="16" r="16" fill="#8DC351" />
          <text x="16" y="22" textAnchor="middle" fontSize="18" fontWeight="bold" fill="white">B</text>
        </svg>
      );
    case 'ton':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className="shrink-0" aria-label="TON">
          <circle cx="16" cy="16" r="16" fill="#0098EA" />
          <path
            d="M11.3 10h9.4c1.7 0 2.8 1.8 1.9 3.3l-5.7 9.8c-.4.7-1.4.7-1.8 0l-5.7-9.8c-.9-1.5.2-3.3 1.9-3.3zm3.7 2.2h-3.7c-.2 0-.3.2-.2.4l3.9 6.7v-7.1zm2 0v7.1l3.9-6.7c.1-.2 0-.4-.2-.4H17z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'ens':
      return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className="shrink-0" aria-label="ENS">
          <circle cx="16" cy="16" r="16" fill="#5298FF" />
          <path d="M15.6 7.5L10 15.8l5.6 3.5V7.5zm.8 0v11.8l5.6-3.5-5.6-8.3zm-.8 13.1l-5.6-3.4 5.6 7.3v-3.9zm.8 0v3.9l5.6-7.3-5.6 3.4z" fill="#FFFFFF" />
        </svg>
      );
  }
}

export function CryptoNetworkPill({ value, results }: { value: string; results?: ProviderResult[] }) {
  const { active } = resolveNodeCryptoNetworks(value, results);
  if (active.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-1">
      {active.slice(0, 3).map((net) => (
        <span
          key={net.id}
          className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[9.5px] font-semibold leading-none ${net.bgClass}`}
          title={`Сеть: ${net.name} (${net.symbol})`}
        >
          <CryptoLogo network={net.id} size={12} />
          {net.symbol}
        </span>
      ))}
      {active.length > 3 && (
        <span className="font-mono text-[9px] text-zinc-400">+{active.length - 3}</span>
      )}
    </span>
  );
}
