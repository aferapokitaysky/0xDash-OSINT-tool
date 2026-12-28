'use client';

import React from 'react';

export type CryptoNetworkId = 'btc' | 'eth' | 'trx' | 'sol' | 'ltc' | 'doge' | 'ton' | 'ens';

export interface CryptoNetworkInfo {
  id: CryptoNetworkId;
  symbol: string;
  name: string;
  color: string;
  bgClass: string;
}

const NETWORKS: Record<CryptoNetworkId, CryptoNetworkInfo> = {
  btc: {
    id: 'btc',
    symbol: 'BTC',
    name: 'Bitcoin',
    color: '#F7931A',
    bgClass: 'border-[#F7931A]/35 bg-[#F7931A]/15 text-[#FBB040]',
  },
  eth: {
    id: 'eth',
    symbol: 'ETH',
    name: 'Ethereum',
    color: '#627EEA',
    bgClass: 'border-[#627EEA]/35 bg-[#627EEA]/15 text-[#8FA8FF]',
  },
  trx: {
    id: 'trx',
    symbol: 'TRX',
    name: 'TRON',
    color: '#FF0013',
    bgClass: 'border-[#FF0013]/35 bg-[#FF0013]/15 text-[#FF6B75]',
  },
  sol: {
    id: 'sol',
    symbol: 'SOL',
    name: 'Solana',
    color: '#14F195',
    bgClass: 'border-[#14F195]/30 bg-[#9945FF]/15 text-[#67F7B8]',
  },
  ltc: {
    id: 'ltc',
    symbol: 'LTC',
    name: 'Litecoin',
    color: '#345D9D',
    bgClass: 'border-[#345D9D]/40 bg-[#345D9D]/20 text-[#93B8F5]',
  },
  doge: {
    id: 'doge',
    symbol: 'DOGE',
    name: 'Dogecoin',
    color: '#C2A633',
    bgClass: 'border-[#C2A633]/40 bg-[#C2A633]/15 text-[#E8CF6A]',
  },
  ton: {
    id: 'ton',
    symbol: 'TON',
    name: 'TON',
    color: '#0098EA',
    bgClass: 'border-[#0098EA]/35 bg-[#0098EA]/15 text-[#5CC8FF]',
  },
  ens: {
    id: 'ens',
    symbol: 'ENS',
    name: 'ENS',
    color: '#5298FF',
    bgClass: 'border-[#5298FF]/35 bg-[#5298FF]/15 text-[#8FC0FF]',
  },
};

export function detectCryptoNetwork(raw: string): CryptoNetworkInfo | null {
  const v = (raw || '').trim();
  if (!v) return null;
  if (/\.eth$/i.test(v)) return NETWORKS.ens;
  if (/^0x[a-fA-F0-9]{40}$/.test(v)) return NETWORKS.eth;
  if (/^(?:bc1[a-z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/.test(v)) return NETWORKS.btc;
  if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(v)) return NETWORKS.trx;
  if (/^(?:ltc1[a-z0-9]{25,62}|[LM][a-km-zA-HJ-NP-Z1-9]{26,33})$/.test(v)) return NETWORKS.ltc;
  if (/^D[5-9A-HJ-NP-U][1-9A-HJ-NP-Za-km-z]{32}$/.test(v)) return NETWORKS.doge;
  if (/^(?:EQ|UQ)[A-Za-z0-9_-]{46}$/.test(v)) return NETWORKS.ton;
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v) && /[0-9]/.test(v) && /[a-z]/.test(v) && /[A-Z]/.test(v)) {
    return NETWORKS.sol;
  }
  return null;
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

export function CryptoNetworkPill({ value }: { value: string }) {
  const net = detectCryptoNetwork(value);
  if (!net) return null;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[9.5px] font-semibold leading-none ${net.bgClass}`}
      title={`Сеть: ${net.name} (${net.symbol})`}
    >
      <CryptoLogo network={net.id} size={12} />
      {net.symbol}
    </span>
  );
}
