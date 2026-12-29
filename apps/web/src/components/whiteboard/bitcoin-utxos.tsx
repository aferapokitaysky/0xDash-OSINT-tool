'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatAtomicAmount } from './wallet-history-display';

export function BitcoinUtxos({ investigationId, monitorId }: { investigationId: string; monitorId: string }) {
  const query = useQuery({ queryKey: ['wallet-utxos', investigationId, monitorId], queryFn: () => api.walletUtxos(investigationId, monitorId), enabled: false, retry: false });
  return <section className="space-y-2 rounded-lg border border-white/10 p-3 text-xs text-zinc-300">
    <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-semibold text-white">Неизрасходованные выходы Bitcoin</h4><button type="button" disabled={query.isFetching} onClick={() => void query.refetch()} className="text-blue-300 underline disabled:opacity-50">{query.isFetching ? 'Загрузка…' : query.data ? 'Обновить' : 'Загрузить UTXO'}</button></div>
    {query.isError && <p role="alert" className="text-rose-300">Не удалось загрузить UTXO. Повторите попытку.</p>}
    {query.data && <><p className="text-zinc-400">{query.data.source} · {new Date(query.data.observedAt).toLocaleString()} · {query.data.items.length} выходов</p>
      <div className="max-h-52 space-y-2 overflow-y-auto">{query.data.items.map((item) => <div key={`${item.txid}:${item.vout}`} className="break-all border-t border-white/5 pt-2"><span className="text-zinc-100">{formatAtomicAmount(item.value, 8)} BTC</span> · {item.status.confirmed ? 'подтверждён' : 'не подтверждён'}<div className="font-mono text-zinc-400">{item.txid}:{item.vout}</div></div>)}</div>
      {query.data.items.length === 0 && <p>Неизрасходованных выходов нет.</p>}
    </>}
  </section>;
}
