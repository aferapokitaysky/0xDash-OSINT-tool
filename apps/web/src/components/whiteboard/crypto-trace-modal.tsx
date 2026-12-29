'use client';

import React, { useMemo, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  ExternalLink,
  GitBranch,
  Loader2,
  Radar,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { safeHttpUrl } from '@/lib/utils';
import {
  api,
  type CryptoTraceChain,
  type CryptoTraceCounterparty,
  type CryptoTraceResponse,
  type GraphNode,
} from '@/lib/api';
import { CryptoLogo, resolveNodeCryptoNetworks } from './crypto-badge';
import { Button } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';
import { walletRecordSummary } from './wallet-history-display';

const CHAIN_OPTIONS: Array<{ id: CryptoTraceChain; label: string }> = [
  { id: 'auto', label: 'Авто' },
  { id: 'BNB', label: 'BNB' },
  { id: 'ETH', label: 'ETH' },
  { id: 'POL', label: 'POL' },
  { id: 'ARB', label: 'ARB' },
  { id: 'BASE', label: 'BASE' },
  { id: 'OP', label: 'OP' },
  { id: 'AVAX', label: 'AVAX' },
  { id: 'BTC', label: 'BTC' },
  { id: 'TRX', label: 'TRX' },
  { id: 'SOL', label: 'SOL' },
  { id: 'TON', label: 'TON' },
];

export function CryptoTraceModal({
  investigationId,
  entity,
  onBoardMutated,
  onClose,
}: {
  investigationId: string;
  entity: GraphNode;
  onBoardMutated: () => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const detectedNet = useMemo(
    () => resolveNodeCryptoNetworks(entity.label, entity.results).primary,
    [entity.label, entity.results],
  );

  const [chain, setChain] = useState<CryptoTraceChain>(() => {
    const id = detectedNet?.id;
    if (
      id &&
      ['ETH', 'BNB', 'POL', 'ARB', 'OP', 'BASE', 'AVAX', 'BTC', 'TRX', 'SOL', 'TON'].includes(id)
    ) {
      return id as CryptoTraceChain;
    }
    return 'auto';
  });
  const [direction, setDirection] = useState<'out' | 'in' | 'both'>('out');
  const [depth, setDepth] = useState<1 | 2 | 3>(1);
  const [limit, setLimit] = useState<number>(10);
  const [minAmount, setMinAmount] = useState<string>('');
  const [stopOnKnown, setStopOnKnown] = useState<boolean>(true);
  const [traceResult, setTraceResult] = useState<CryptoTraceResponse | null>(null);
  const [branchingId, setBranchingId] = useState<string | null>(null);

  const monitorKey = ['wallet-monitors', investigationId, entity.id];
  const monitorsQuery = useQuery({
    queryKey: monitorKey,
    queryFn: () => api.walletMonitors(investigationId, entity.id),
    refetchInterval: 15_000,
  });

  const selectedChain = chain === 'auto' && detectedNet?.id ? detectedNet.id.toUpperCase() : chain.toUpperCase();
  const monitorSupported = ['ETH', 'POL', 'ARB', 'OP', 'BASE', 'BTC', 'TRX'].includes(selectedChain);
  const existingWatch = useMemo(() => {
    return (monitorsQuery.data ?? []).find((monitor) => monitor.chain === selectedChain && monitor.active);
  }, [monitorsQuery.data, selectedChain]);

  const historyQuery = useInfiniteQuery({
    queryKey: ['wallet-history', investigationId, existingWatch?.id],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api.walletHistory(investigationId, existingWatch!.id, pageParam),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: Boolean(existingWatch),
    refetchInterval: 30_000,
  });

  const toggleTrackMut = useMutation({
    mutationFn: async () => {
      if (existingWatch) {
        await api.stopWalletMonitor(investigationId, existingWatch.id);
        return false;
      }
      await api.startWalletMonitor(investigationId, entity.id, selectedChain);
      return true;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: monitorKey });
    },
  });

  const traceMut = useMutation({
    mutationFn: (override?: { entityId?: string; depth?: number; direction?: 'out' | 'in' | 'both' }) =>
      api.traceCryptoWallet(investigationId, {
        entityId: override?.entityId ?? entity.id,
        chain,
        direction: override?.direction ?? direction,
        depth: override?.depth ?? depth,
        limit,
        minAmount: minAmount.trim() ? Math.max(0, Number(minAmount) || 0) : 0,
        stopOnKnownExchanges: stopOnKnown,
      }),
    onSuccess: (data) => {
      setTraceResult(data);
      setBranchingId(null);
      onBoardMutated();
    },
    onError: () => {
      setBranchingId(null);
    },
  });

  function branchFromCounterparty(cp: CryptoTraceCounterparty) {
    if (!cp.entityId || traceMut.isPending) return;
    setBranchingId(cp.entityId);
    traceMut.mutate({ entityId: cp.entityId, depth: 1, direction: 'out' });
  }

  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClose}
    >
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="wb-card animate-scale-up flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/[0.1] bg-[#131318]/98 shadow-[0_24px_80px_rgba(0,0,0,0.88)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.09] bg-white/[0.04]">
              {detectedNet ? (
                <CryptoLogo network={detectedNet.id} size={20} />
              ) : (
                <GitBranch className="h-4 w-4 text-[#98aee2]" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-white">Трассировка и трекинг кошелька</h2>
                {existingWatch && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                    На треке
                  </span>
                )}
              </div>
              <p className="truncate font-mono text-[11px] text-zinc-400">{entity.label}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={toggleTrackMut.isPending || monitorsQuery.isLoading || monitorsQuery.isError || (!existingWatch && !monitorSupported)}
              onClick={() => toggleTrackMut.mutate()}
              title={
                existingWatch
                  ? 'Снять кошелёк с мониторинга'
                  : monitorSupported
                    ? `Поставить кошелёк на постоянный мониторинг (${selectedChain})`
                    : 'Выберите поддерживаемую сеть мониторинга: ETH, POL, ARB, OP, BASE, BTC или TRX'
              }
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-45 disabled:cursor-not-allowed',
                existingWatch
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                  : 'border-white/[0.1] bg-white/[0.04] text-zinc-200 hover:border-[#6c8cd5]/50 hover:bg-[#6c8cd5]/15 hover:text-white',
              )}
            >
              {toggleTrackMut.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Radar className="h-3.5 w-3.5" />
              )}
              <span>{existingWatch ? 'На треке' : 'Поставить на трек'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.06] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Controls */}
        <div className="space-y-3 border-b border-white/[0.07] bg-[#16161c] px-5 py-3.5 text-xs">
          {monitorsQuery.isError && <p role="alert" className="text-rose-300">Не удалось загрузить состояние мониторинга.</p>}
          {toggleTrackMut.isError && <p role="alert" className="text-rose-300">{toggleTrackMut.error instanceof Error ? toggleTrackMut.error.message : 'Не удалось изменить мониторинг.'}</p>}
          {existingWatch && <p className="text-zinc-300">{existingWatch.status === 'ERROR' ? `Ошибка синхронизации: ${existingWatch.error}` : existingWatch.backfillDone ? 'Первичная загрузка завершена, новые записи проверяются каждую минуту.' : 'Первичная загрузка истории продолжается.'}</p>}
          {/* Chain selector */}
          <div className="space-y-1.5">
            <span className="text-[10.5px] font-medium text-zinc-400">Сеть блокчейна</span>
            <div className="flex flex-wrap gap-1">
              {CHAIN_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setChain(opt.id)}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition',
                    chain === opt.id
                      ? 'border-[#6c8cd5]/60 bg-[#6c8cd5]/20 text-white'
                      : 'border-white/[0.07] bg-white/[0.02] text-zinc-400 hover:border-white/[0.15] hover:text-zinc-200',
                  )}
                >
                  {opt.id !== 'auto' && <CryptoLogo network={opt.id.toLowerCase() as Lowercase<Exclude<CryptoTraceChain, 'auto'>>} size={12} />}
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Direction + Depth + Filters */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <span className="text-[10.5px] font-medium text-zinc-400">Направление переводов</span>
              <div className="flex rounded-lg border border-white/[0.08] bg-[#111116] p-0.5">
                {(
                  [
                    ['out', 'Исходящие', ArrowUpRight],
                    ['in', 'Входящие', ArrowDownLeft],
                    ['both', 'Все', ArrowLeftRight],
                  ] as const
                ).map(([val, lbl, Icon]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setDirection(val)}
                    className={cn(
                      'flex flex-1 items-center justify-center gap-1 rounded-md py-1 text-[10.5px] font-medium transition',
                      direction === val ? 'bg-[#6c8cd5]/25 text-white' : 'text-zinc-400 hover:text-zinc-200',
                    )}
                  >
                    <Icon className="h-3 w-3" />
                    <span>{lbl}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[10.5px] font-medium text-zinc-400">Глубина (хопы)</span>
              <div className="flex rounded-lg border border-white/[0.08] bg-[#111116] p-0.5">
                {([1, 2, 3] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDepth(d)}
                    className={cn(
                      'flex-1 rounded-md py-1 text-[10.5px] font-medium transition',
                      depth === d ? 'bg-[#6c8cd5]/25 text-white' : 'text-zinc-400 hover:text-zinc-200',
                    )}
                  >
                    {d} {d === 1 ? 'хоп' : 'хопа'}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <span className="text-[10.5px] font-medium text-zinc-400">Мин. сумма</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={minAmount}
                  onChange={(e) => setMinAmount(e.target.value)}
                  placeholder="0"
                  className="field py-1 font-mono text-[11px]"
                />
              </div>
              <div className="space-y-1">
                <span className="text-[10.5px] font-medium text-zinc-400">Лимит узлов</span>
                <input
                  type="number"
                  min="1"
                  max="25"
                  value={limit}
                  onChange={(e) => setLimit(Math.max(1, Math.min(25, Number(e.target.value) || 10)))}
                  className="field py-1 font-mono text-[11px]"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-zinc-300">
              <input
                type="checkbox"
                checked={stopOnKnown}
                onChange={(e) => setStopOnKnown(e.target.checked)}
                className="rounded border-white/20 accent-[#6c8cd5]"
              />
              Останавливать цепочку на известных биржах и миксерах (Binance, Coinbase, Tornado Cash…)
            </label>

            <Button
              variant="primary"
              loading={traceMut.isPending && !branchingId}
              onClick={() => traceMut.mutate(undefined)}
              className="shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Найти переводы и нанести на граф
            </Button>
          </div>

          {traceMut.isError && (
            <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300">
              {traceMut.error instanceof Error ? traceMut.error.message : 'Ошибка трассировки кошелька'}
            </p>
          )}
        </div>

        {/* Results Feed: Counterparties + 1-click Branching */}
        <div className="wb-scroll flex-1 overflow-y-auto p-4">
          {existingWatch && <section className="mb-5 space-y-2" aria-label="История кошелька">
            <h3 className="text-sm font-semibold text-white">История {existingWatch.chain}</h3>
            <p className="text-xs text-zinc-400">Записи источника {existingWatch.chain === 'BTC' ? 'Blockstream' : existingWatch.chain === 'TRX' ? 'TronGrid' : existingWatch.chain === 'SOL' ? 'Solana RPC' : existingWatch.chain === 'TON' ? 'Toncenter' : existingWatch.chain === 'AVAX' ? 'Routescan' : existingWatch.chain === 'BNB' ? 'Etherscan' : 'Blockscout'}.</p>
            {historyQuery.isError && <p role="alert" className="text-rose-300">Не удалось загрузить историю.</p>}
            {historyQuery.data?.pages.flatMap((page) => page.items).map((record) => { const summary = walletRecordSummary(record, existingWatch.chain); return <article key={record.id} className="rounded-lg border border-white/10 p-3 text-xs text-zinc-300">
              <div>{new Date(record.occurredAt).toLocaleString()} · {record.source === 'token' ? 'Событие токена' : 'Транзакция'}</div>
              <div className="mt-1 break-all text-zinc-100">{summary.label}{summary.amount ? ` · ${summary.amount}` : ''}</div>
              {summary.hash && <div className="mt-1 break-all font-mono text-zinc-400">{summary.hash}</div>}
              {summary.from && <div className="mt-1 break-all">От: {summary.from}</div>}
              {summary.to && <div className="mt-1 break-all">Кому: {summary.to}</div>}
              <details className="mt-2"><summary className="cursor-pointer text-zinc-400">Данные источника</summary><pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-all text-[10px]">{JSON.stringify(record.data, null, 2)}</pre></details>
            </article>})}
            {historyQuery.hasNextPage && <button type="button" disabled={historyQuery.isFetchingNextPage} onClick={() => void historyQuery.fetchNextPage()} className="text-xs text-blue-300 underline">Показать ещё</button>}
          </section>}
          {!traceResult ? (
            <div className="py-10 text-center text-xs text-zinc-500">
              Выберите сеть и направление, затем нажмите <span className="text-zinc-300">«Найти переводы и нанести на граф»</span>.
              <br />
              Все найденные контрагенты появятся на доске со стрелками сумм — от любого из них можно ветвиться дальше.
            </div>
          ) : (
            <div className="space-y-3">
              {/* Summary Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2 text-emerald-300">
                  <Check className="h-4 w-4 shrink-0" />
                  <span>
                    Сеть <strong>{traceResult.chain}</strong> · просканировано {traceResult.totalTransfersScanned} переводов · добавлено{' '}
                    <strong>{traceResult.nodesAdded}</strong> кошельков и <strong>{traceResult.edgesAdded}</strong> связей на граф
                  </span>
                </div>
              </div>

              {traceResult.stoppedAtKnown.length > 0 && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-3.5 py-2 text-[11px] text-amber-200">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>
                    Цепочка остановлена на известных адресах: {traceResult.stoppedAtKnown.join(', ')}
                  </span>
                </div>
              )}

              {traceResult.counterparties.length === 0 ? (
                <p className="py-6 text-center text-xs text-zinc-500">
                  По заданным фильтрам переводов в сети {traceResult.chain} не найдено. Попробуйте выбрать другую сеть или направление «Все».
                </p>
              ) : (
                <div className="space-y-1.5">
                  {traceResult.counterparties.map((cp, idx) => (
                    <div
                      key={`${cp.address}-${cp.direction}-${cp.symbol}-${idx}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-xs transition hover:border-white/[0.14] hover:bg-white/[0.04]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={cn(
                              'inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold',
                              cp.direction === 'out'
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-emerald-500/15 text-emerald-300',
                            )}
                          >
                            {cp.direction === 'out' ? 'OUT →' : 'IN ←'}
                          </span>
                          <span className="font-mono text-xs font-semibold text-white">
                            {cp.totalAmount} {cp.symbol}
                          </span>
                          <span className="font-mono text-[10px] text-zinc-500">
                            ({cp.txCount} tx · hop {cp.hop})
                          </span>
                          {cp.attribution && (
                            <span
                              className={cn(
                                'rounded-full px-2 py-0.5 text-[9.5px] font-medium',
                                cp.attribution.category === 'sanctioned' || cp.attribution.category === 'mixer'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-[#6c8cd5]/20 text-[#bacaee]',
                              )}
                            >
                              {cp.attribution.label}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate font-mono text-[10.5px] text-zinc-400">
                          {cp.address}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {safeHttpUrl(cp.explorerUrl) && (
                          <a
                            href={safeHttpUrl(cp.explorerUrl)!}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Открыть транзакцию в обозревателе блоков"
                            className="rounded-lg border border-white/[0.08] p-1.5 text-zinc-400 transition hover:bg-white/[0.08] hover:text-white"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                        {cp.entityId && (
                          <button
                            type="button"
                            disabled={traceMut.isPending}
                            onClick={() => branchFromCounterparty(cp)}
                            title="Ответвиться дальше (+1 хоп исходящих переводов от этого кошелька)"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#6c8cd5]/40 bg-[#6c8cd5]/15 px-2.5 py-1.5 text-[11px] font-medium text-[#c7d6f5] transition hover:bg-[#6c8cd5]/30 hover:text-white disabled:opacity-40"
                          >
                            {branchingId === cp.entityId ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <GitBranch className="h-3 w-3" />
                            )}
                            <span>Ветвить</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
