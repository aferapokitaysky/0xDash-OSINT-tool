'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export function WalletHistoricalPrice({ investigationId, monitorId, transferId }: { investigationId: string; monitorId: string; transferId: string }) {
  const query = useQuery({
    queryKey: ['wallet-price', investigationId, monitorId, transferId],
    queryFn: () => api.walletHistoricalPrice(investigationId, monitorId, transferId),
    enabled: false,
    retry: false,
    staleTime: 60 * 60 * 1000,
  });
  if (query.isFetching) return <span className="text-zinc-400">Загрузка цены…</span>;
  if (query.isError) return <button type="button" onClick={() => void query.refetch()} className="text-rose-300 underline">Не удалось получить цену. Повторить</button>;
  if (query.isSuccess && !query.data.price) return <span className="text-zinc-400">Историческая цена недоступна.</span>;
  if (query.data?.price) {
    const { usd, symbol, timestamp, source } = query.data.price;
    return <span className="text-zinc-400">1 {symbol || 'токен'} ≈ ${usd.toLocaleString('en-US', { maximumSignificantDigits: 8 })} · {source}, {new Date(timestamp * 1000).toLocaleString()}</span>;
  }
  return <button type="button" onClick={() => void query.refetch()} className="text-blue-300 underline">Показать историческую цену</button>;
}
