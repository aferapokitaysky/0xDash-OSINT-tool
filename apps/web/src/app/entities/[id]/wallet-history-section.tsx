'use client';

import { useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Button, GlassSelect } from '@/components/ui/primitives';
import { walletRecordSummary } from '@/components/whiteboard/wallet-history-display';

const copy = {
  ru: {
    title: 'История мониторинга',
    chain: 'Сеть',
    none: 'Для этого кошелька мониторинг на доске не настроен.',
    loading: 'Загрузка истории…',
    error: 'Не удалось загрузить историю мониторинга.',
    retry: 'Повторить',
    more: 'Загрузить ещё',
    shown: 'Показано',
    of: 'из',
    source: 'Источник',
    empty: 'Сохранённых транзакций пока нет.',
    syncing: 'Первичная загрузка истории не завершена.',
    completed: 'Первичная загрузка завершена.',
    active: 'Мониторинг включён',
    paused: 'Мониторинг остановлен',
    checked: 'Последняя проверка',
    from: 'От',
    to: 'Кому',
    status: 'Состояние',
  },
  uk: {
    title: 'Історія моніторингу',
    chain: 'Мережа',
    none: 'Для цього гаманця моніторинг на дошці не налаштовано.',
    loading: 'Завантаження історії…',
    error: 'Не вдалося завантажити історію моніторингу.',
    retry: 'Повторити',
    more: 'Завантажити ще',
    shown: 'Показано',
    of: 'із',
    source: 'Джерело',
    empty: 'Збережених транзакцій поки немає.',
    syncing: 'Початкове завантаження історії не завершено.',
    completed: 'Початкове завантаження завершено.',
    active: 'Моніторинг увімкнено',
    paused: 'Моніторинг зупинено',
    checked: 'Остання перевірка',
    from: 'Від',
    to: 'Кому',
    status: 'Стан',
  },
  en: {
    title: 'Monitoring history',
    chain: 'Network',
    none: 'This wallet is not monitored on this board.',
    loading: 'Loading history…',
    error: 'Could not load monitoring history.',
    retry: 'Retry',
    more: 'Load more',
    shown: 'Shown',
    of: 'of',
    source: 'Source',
    empty: 'No saved transactions yet.',
    syncing: 'Initial history load is incomplete.',
    completed: 'Initial history load completed.',
    active: 'Monitoring active',
    paused: 'Monitoring paused',
    checked: 'Last checked',
    from: 'From',
    to: 'To',
    status: 'Status',
  },
} as const;

export function WalletHistorySection({
  investigationId,
  entityId,
  address,
  language,
}: {
  investigationId: string;
  entityId: string;
  address: string;
  language: 'ru' | 'uk' | 'en';
}) {
  const t = copy[language];
  const [selectedId, setSelectedId] = useState('');
  const monitors = useQuery({
    queryKey: ['wallet-monitors', investigationId, entityId],
    queryFn: () => api.walletMonitors(investigationId, entityId),
  });
  const selected = monitors.data?.find((monitor) => monitor.id === selectedId) ?? monitors.data?.[0];
  const history = useInfiniteQuery({
    queryKey: ['wallet-history', investigationId, selected?.id],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api.walletHistory(investigationId, selected!.id, pageParam),
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: Boolean(selected),
  });
  const items = history.data?.pages.flatMap((page) => page.items) ?? [];
  const total = history.data?.pages[0]?.total ?? 0;
  return (
    <div className="mt-6 border-t border-white/[0.08] pt-5">
      <h3 className="text-sm font-semibold text-zinc-100">{t.title}</h3>
      {monitors.isLoading ? (
        <p className="mt-3 text-sm text-zinc-400">{t.loading}</p>
      ) : monitors.isError ? (
        <div className="mt-3">
          <p className="text-sm text-rose-300">{t.error}</p>
          <Button className="print-hide mt-2" variant="secondary" onClick={() => void monitors.refetch()}>
            {t.retry}
          </Button>
        </div>
      ) : !selected ? (
        <p className="mt-3 text-sm text-zinc-400">{t.none}</p>
      ) : (
        <>
          <div className="print-hide mt-3 max-w-64">
            <GlassSelect
              value={selected.id}
              onChange={setSelectedId}
              ariaLabel={t.chain}
              options={(monitors.data ?? []).map((monitor) => ({ value: monitor.id, label: monitor.chain }))}
            />
          </div>
          <p className="mt-3 text-xs text-zinc-400">
            {t.chain} {selected.chain} · {selected.active ? t.active : t.paused} ·{' '}
            {selected.backfillDone ? t.completed : t.syncing}
          </p>
          {selected.lastCheckedAt && (
            <p className="mt-1 text-xs text-zinc-500">
              {t.checked} {new Date(selected.lastCheckedAt).toLocaleString(language)}
            </p>
          )}
          {selected.error && (
            <p className="mt-2 text-xs text-rose-300">
              {t.status}: {selected.error}
            </p>
          )}
          {history.isLoading ? (
            <p className="mt-3 text-sm text-zinc-400">{t.loading}</p>
          ) : history.isError && !history.data ? (
            <div className="mt-3">
              <p className="text-sm text-rose-300">{t.error}</p>
              <Button className="print-hide mt-2" variant="secondary" onClick={() => void history.refetch()}>
                {t.retry}
              </Button>
            </div>
          ) : (
            <>
              <p className="mt-3 text-xs text-zinc-500">
                {t.shown} {items.length} {t.of} {total}
              </p>
              {items.length === 0 ? (
                <p className="mt-3 text-sm text-zinc-400">{t.empty}</p>
              ) : (
                <div className="mt-3 space-y-2">
                  {items.map((record) => {
                    const summary = walletRecordSummary(record, selected.chain, address);
                    return (
                      <article key={record.id} className="rounded-lg border border-white/[0.07] p-3">
                        <div className="flex flex-wrap justify-between gap-2 text-xs text-zinc-400">
                          <span>
                            {new Date(record.occurredAt).toLocaleString(language)} · {t.source}{' '}
                            {record.source}
                          </span>
                          {summary.amount && <b className="text-zinc-100">{summary.amount}</b>}
                        </div>
                        {summary.hash && (
                          <p className="mt-2 break-all font-mono text-xs text-blue-300">{summary.hash}</p>
                        )}
                        {summary.from && (
                          <p className="mt-1 break-all text-xs text-zinc-400">
                            {t.from} {summary.from}
                          </p>
                        )}
                        {summary.to && (
                          <p className="mt-1 break-all text-xs text-zinc-400">
                            {t.to} {summary.to}
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
              {history.isFetchNextPageError && <p className="mt-3 text-sm text-rose-300">{t.error}</p>}
              {history.hasNextPage && (
                <Button
                  className="print-hide mt-3"
                  variant="secondary"
                  loading={history.isFetchingNextPage}
                  onClick={() => void history.fetchNextPage()}
                >
                  {history.isFetchNextPageError ? t.retry : t.more}
                </Button>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
