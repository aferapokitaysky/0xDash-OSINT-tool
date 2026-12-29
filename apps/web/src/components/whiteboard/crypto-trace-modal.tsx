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
import { walletMonitorStatus, walletRecordSummary } from './wallet-history-display';
import { WalletHistoricalPrice } from './wallet-historical-price';
import { BitcoinUtxos } from './bitcoin-utxos';

type SelectableChain = CryptoTraceChain | 'LTC' | 'DASH' | 'DOGE' | 'BCH';
const CHAIN_OPTIONS: Array<{ id: SelectableChain; label: string }> = [
  { id: 'auto', label: 'Авто' },
  { id: 'BNB', label: 'BNB' },
  { id: 'ETH', label: 'ETH' },
  { id: 'POL', label: 'POL' },
  { id: 'ARB', label: 'ARB' },
  { id: 'BASE', label: 'BASE' },
  { id: 'OP', label: 'OP' },
  { id: 'AVAX', label: 'AVAX' },
  { id: 'BTC', label: 'BTC' },
  { id: 'LTC', label: 'LTC' },
  { id: 'DASH', label: 'DASH' },
  { id: 'DOGE', label: 'DOGE' },
  { id: 'BCH', label: 'BCH' },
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

  const [chain, setChain] = useState<SelectableChain>(() => {
    const id = detectedNet?.id.toUpperCase();
    if (
      id &&
      ['ETH', 'BNB', 'POL', 'ARB', 'OP', 'BASE', 'AVAX', 'BTC', 'LTC', 'DASH', 'DOGE', 'BCH', 'TRX', 'SOL', 'TON'].includes(id)
    ) {
      return id as SelectableChain;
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
  const monitorSupported = ['ETH', 'BNB', 'POL', 'ARB', 'OP', 'BASE', 'AVAX', 'BTC', 'LTC', 'DASH', 'DOGE', 'BCH', 'TRX', 'SOL', 'TON'].includes(selectedChain);
  const monitoringOnly = ['LTC', 'DASH', 'DOGE', 'BCH'].includes(selectedChain);
  const selectedMonitor = useMemo(() => (monitorsQuery.data ?? []).find((monitor) => monitor.chain === selectedChain), [monitorsQuery.data, selectedChain]);
  const existingWatch = selectedMonitor?.active ? selectedMonitor : undefined;

  const historyQuery = useInfiniteQuery({
    queryKey: ['wallet-history', investigationId, selectedMonitor?.id],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api.walletHistory(investigationId, selectedMonitor!.id, pageParam),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: Boolean(selectedMonitor),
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

  const rescanMut = useMutation({
    mutationFn: () => api.rescanWalletMonitor(investigationId, selectedMonitor!.id),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: monitorKey }); },
  });

  const graphMut = useMutation({
    mutationFn: ({ monitorId, transferId }: { monitorId: string; transferId: string }) => api.addWalletTransactionToGraph(investigationId, monitorId, transferId),
    onSuccess: () => { onBoardMutated(); },
  });

  const traceMut = useMutation({
    mutationFn: (override?: { entityId?: string; depth?: number; direction?: 'out' | 'in' | 'both' }) => {
      if (chain === 'LTC' || chain === 'DASH' || chain === 'DOGE' || chain === 'BCH' || monitoringOnly) throw new Error('Трассировка этой сети на граф пока не подключена. Доступна история мониторинга.');
      return api.traceCryptoWallet(investigationId, {
        entityId: override?.entityId ?? entity.id,
        chain,
        direction: override?.direction ?? direction,
        depth: override?.depth ?? depth,
        limit,
        minAmount: minAmount.trim() ? Math.max(0, Number(minAmount) || 0) : 0,
        stopOnKnownExchanges: stopOnKnown,
      });
    },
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
              disabled={toggleTrackMut.isPending || rescanMut.isPending || monitorsQuery.isLoading || monitorsQuery.isError || (!existingWatch && !monitorSupported)}
              onClick={() => toggleTrackMut.mutate()}
              title={
                existingWatch
                  ? 'Снять кошелёк с мониторинга'
                  : monitorSupported
                    ? `Поставить кошелёк на постоянный мониторинг (${selectedChain})`
                    : 'Выберите поддерживаемую сеть мониторинга'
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
          {rescanMut.isError && <p role="alert" className="text-rose-300">{rescanMut.error instanceof Error ? rescanMut.error.message : 'Не удалось запустить повторную загрузку.'}</p>}
          {existingWatch && <div aria-live="polite" className="text-zinc-300"><p>{walletMonitorStatus(existingWatch)}</p>{existingWatch.lastCheckedAt && <p className="mt-1 text-zinc-400">Последняя завершённая проверка: {new Date(existingWatch.lastCheckedAt).toLocaleString()}</p>}</div>}
          {selectedMonitor && !selectedMonitor.active && <div className="flex flex-wrap items-center gap-3 text-zinc-400"><span>Мониторинг остановлен, история сохранена.</span><button type="button" disabled={rescanMut.isPending || toggleTrackMut.isPending} onClick={() => rescanMut.mutate()} className="text-blue-300 underline disabled:opacity-50">Загрузить историю заново</button></div>}
          {/* Chain selector */}
          <div className="space-y-1.5">
            <span className="text-[10.5px] font-medium text-zinc-400">Сеть блокчейна</span>
            <div className="flex flex-wrap gap-1">
              {CHAIN_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => { setChain(opt.id); setTraceResult(null); }}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition',
                    chain === opt.id
                      ? 'border-[#6c8cd5]/60 bg-[#6c8cd5]/20 text-white'
                      : 'border-white/[0.07] bg-white/[0.02] text-zinc-400 hover:border-white/[0.15] hover:text-zinc-200',
                  )}
                >
                  {opt.id !== 'auto' && <CryptoLogo network={opt.id.toLowerCase() as Lowercase<Exclude<SelectableChain, 'auto'>>} size={12} />}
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
              disabled={monitoringOnly}
              loading={traceMut.isPending && !branchingId}
              onClick={() => traceMut.mutate(undefined)}
              className="shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Найти переводы и нанести на граф
            </Button>
            {monitoringOnly && <span className="text-zinc-400">Для этой сети доступна история мониторинга; трассировка на граф пока не подключена.</span>}
          </div>

          {traceMut.isError && (
            <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300">
              {traceMut.error instanceof Error ? traceMut.error.message : 'Ошибка трассировки кошелька'}
            </p>
          )}
        </div>

        {/* Results Feed: Counterparties + 1-click Branching */}
        <div className="wb-scroll flex-1 overflow-y-auto p-4">
          {selectedMonitor && <section className="mb-5 space-y-2" aria-label="История кошелька">
            <h3 className="text-sm font-semibold text-white">История {selectedMonitor.chain}</h3>
            {historyQuery.data && <p className="text-xs text-zinc-400">Сохранено записей: {historyQuery.data.pages[0]?.total ?? 0}. Их количество зависит от источника и состояния загрузки.</p>}
            <p className="text-xs text-zinc-400">Записи источника {selectedMonitor.chain === 'BTC' ? 'Blockstream' : selectedMonitor.chain === 'LTC' ? 'Litecoin Space' : ['DASH', 'DOGE', 'BCH'].includes(selectedMonitor.chain) ? `${selectedMonitor.chain} Blockbook` : selectedMonitor.chain === 'TRX' ? 'TronGrid' : selectedMonitor.chain === 'SOL' ? 'Solana RPC / Helius' : selectedMonitor.chain === 'TON' ? 'Toncenter' : selectedMonitor.chain === 'AVAX' || selectedMonitor.historyProvider === 'routescan' ? 'Routescan' : selectedMonitor.chain === 'BNB' ? 'Etherscan' : 'Blockscout'}.</p>
            {selectedMonitor.chain === 'BTC' && <BitcoinUtxos investigationId={investigationId} monitorId={selectedMonitor.id} />}
            {historyQuery.isLoading && <p role="status" className="text-zinc-400">Загрузка сохранённой истории…</p>}
            {historyQuery.isError && <div role="alert" className="text-rose-300">Не удалось загрузить историю. <button type="button" onClick={() => void (historyQuery.isFetchNextPageError ? historyQuery.fetchNextPage() : historyQuery.refetch())} className="underline">Повторить</button></div>}
            {historyQuery.isSuccess && historyQuery.data.pages[0]?.total === 0 && <p className="text-zinc-400">{selectedMonitor.backfillDone ? 'Источник не вернул записей для этого кошелька.' : selectedMonitor.active ? 'Сохранённых записей пока нет. Первичная загрузка ещё не завершена.' : 'Сохранённых записей нет. Мониторинг остановлен до завершения загрузки.'}</p>}
            {historyQuery.data?.pages.flatMap((page) => page.items).map((record) => { const summary = walletRecordSummary(record, selectedMonitor.chain, entity.label); return <article key={record.id} className="rounded-lg border border-white/10 p-3 text-xs text-zinc-300">
              <div>{new Date(record.occurredAt).toLocaleString()} · {record.source === 'token' ? 'Событие токена' : record.source === 'internal' ? 'Внутренняя транзакция' : record.source === 'nft' || record.source === 'multiToken' ? 'Событие NFT' : 'Транзакция'}</div>
              <div className="mt-1 break-all text-zinc-100">{summary.label}{summary.amount ? ` · ${summary.amount}` : ''}</div>
              {summary.hash && <div className="mt-1 break-all font-mono text-zinc-400">{summary.hash}</div>}
              {summary.from && <div className="mt-1 break-all">От: {summary.from}</div>}
              {summary.to && <div className="mt-1 break-all">Кому: {summary.to}</div>}
              {['BTC', 'LTC', 'DASH', 'DOGE', 'BCH'].includes(selectedMonitor.chain) && <div className="mt-2">
                <button type="button" disabled={graphMut.isPending} onClick={() => graphMut.mutate({ monitorId: selectedMonitor.id, transferId: record.id })} className="text-blue-300 underline disabled:opacity-50">
                  {graphMut.isPending && graphMut.variables?.transferId === record.id ? 'Добавление…' : 'Добавить транзакцию на граф'}
                </button>
                {graphMut.isSuccess && graphMut.variables?.transferId === record.id && <p role="status" className="mt-1 text-zinc-400">Добавлено связей: {graphMut.data.edges}.{graphMut.data.omitted > 0 ? ` Не показано входов и выходов: ${graphMut.data.omitted}.` : ''}</p>}
                {graphMut.isError && graphMut.variables?.transferId === record.id && <p role="alert" className="mt-1 text-rose-300">{graphMut.error instanceof Error ? graphMut.error.message : 'Не удалось добавить транзакцию на граф.'}</p>}
              </div>}
              <div className="mt-2"><WalletHistoricalPrice investigationId={investigationId} monitorId={selectedMonitor.id} transferId={record.id} /></div>
              <details className="mt-2"><summary className="cursor-pointer text-zinc-400">Данные источника</summary><pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-all text-[10px]">{JSON.stringify(record.data, null, 2)}</pre></details>
            </article>})}
            {historyQuery.hasNextPage && <button type="button" disabled={historyQuery.isFetchingNextPage} onClick={() => void historyQuery.fetchNextPage()} className="text-xs text-blue-300 underline disabled:opacity-50">{historyQuery.isFetchingNextPage ? 'Загрузка…' : 'Показать ещё'}</button>}
          </section>}
          {!traceResult ? (
            <div className="py-10 text-center text-xs text-zinc-500">
              {monitoringOnly ? 'История появится после запуска мониторинга. Трассировка этой сети на граф пока недоступна.' : <>
                Выберите сеть и направление, затем нажмите <span className="text-zinc-300">«Найти переводы и нанести на граф»</span>.
                <br />
                Все найденные контрагенты появятся на доске со стрелками сумм — от любого из них можно ветвиться дальше.
              </>}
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
