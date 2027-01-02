'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Search, Sparkles, Trash2, X } from 'lucide-react';
import { api, type EntityKind } from '@/lib/api';
import { Badge, Button, EmptyState, GlassSelect, QueryError, Skeleton } from '@/components/ui/primitives';

const kinds: EntityKind[] = ['IP', 'DOMAIN', 'URL', 'EMAIL', 'HASH', 'USERNAME', 'PHONE', 'CRYPTO_WALLET', 'ASN', 'PERSON', 'COMPANY', 'SOCIAL_PROFILE'];

export default function EntitiesPage() {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [kind, setKind] = useState<string>('ALL');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const purgeOrphansMut = useMutation({
    mutationFn: () => api.purgeOrphanEntities(),
    onSuccess: (res) => {
      setStatusMsg(res.deleted > 0 ? `Удалено неиспользуемых сущностей: ${res.deleted}` : 'Лишних неиспользуемых сущностей не найдено');
      void queryClient.invalidateQueries({ queryKey: ['entities'] });
    },
    onError: (err) => {
      setStatusMsg(err instanceof Error ? err.message : 'Не удалось очистить реестр');
    },
  });

  const deleteEntityMut = useMutation({
    mutationFn: (id: string) => api.deleteEntity(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['entities'] });
    },
    onError: (err) => {
      setStatusMsg(err instanceof Error ? err.message : 'Не удалось удалить сущность');
    },
  });

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const entities = useInfiniteQuery({
    queryKey: ['entities', debouncedQuery, kind],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams();
      params.set('limit', '50');
      if (debouncedQuery) params.set('q', debouncedQuery);
      if (kind !== 'ALL') params.set('kind', kind);
      if (pageParam) params.set('cursor', pageParam);
      return api.entities(`?${params.toString()}`);
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const seenIds = new Set<string>();
  const items = (entities.data?.pages ?? []).flatMap((p) => p.items).filter((item) => {
    if (seenIds.has(item.id)) return false;
    seenIds.add(item.id);
    return true;
  });
  const totalCount = entities.data?.pages[0]?.total ?? items.length;
  const hasFilters = Boolean(query.trim() || kind !== 'ALL');

  const kindOptions = [
    { value: 'ALL', label: 'Все типы сущностей' },
    ...kinds.map((k) => ({ value: k, label: k })),
  ];

  return (
    <div className="mx-auto max-w-6xl animate-fade-up space-y-6 pb-12">
      <header className="ledger-heading flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Реестр / индикаторы</p>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-tight text-white">Сущности</h1>
          <p className="mt-1.5 max-w-2xl text-xs leading-5 text-zinc-400">
            Серверный поиск и фильтрация по всем индикаторам на ваших досках. Нажмите на карточку, чтобы открыть полное досье.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!entities.isLoading && (
            <span className="rounded-lg border border-white/[0.08] bg-[#18181b] px-2.5 py-1 font-mono text-[11px] text-zinc-400">
              Найдено: {totalCount}
            </span>
          )}
          <Button
            variant="ghost"
            loading={purgeOrphansMut.isPending}
            onClick={() => purgeOrphansMut.mutate()}
            title="Удалить сущности, не привязанные ни к одной активной доске"
            className="border border-white/[0.08] bg-[#18181b] px-3 py-1.5 text-xs text-zinc-300 hover:border-white/[0.16] hover:text-white"
          >
            <Sparkles className="h-3.5 w-3.5 text-zinc-400" />
            <span>Очистить неиспользуемые</span>
          </Button>
        </div>
      </header>

      {statusMsg && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#18181b] px-3.5 py-2 text-xs text-zinc-200">
          <span>{statusMsg}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            aria-label="Закрыть уведомление"
            className="text-zinc-500 transition hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-[1fr_240px_auto]">
        <label className="glass-panel flex items-center gap-3 px-3.5 py-2.5">
          <Search className="h-4 w-4 text-zinc-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Поиск сущностей по значению"
            className="w-full bg-transparent text-sm text-white outline-none placeholder:text-zinc-500"
            placeholder="Поиск по базе (IP, домен, email, кошелёк…)"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Очистить поиск"
              className="text-zinc-500 hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </label>
        <GlassSelect value={kind} onChange={setKind} options={kindOptions} ariaLabel="Тип сущности" />
        {hasFilters && (
          <Button
            variant="ghost"
            onClick={() => {
              setQuery('');
              setKind('ALL');
            }}
            className="border border-white/[0.08] px-3 py-2 text-xs"
          >
            Сбросить
          </Button>
        )}
      </div>

      {entities.isLoading && (
        <div className="grid gap-3 md:grid-cols-2">
          {[1, 2, 3, 4].map((x) => (
            <Skeleton key={x} className="h-28" />
          ))}
        </div>
      )}
      {entities.isError && <QueryError error={entities.error} onRetry={() => void entities.refetch()} />}
      {!entities.isLoading && !entities.isError && !items.length && (
        <EmptyState
          title={hasFilters ? 'Ничего не найдено' : 'Реестр пока пуст'}
          description={
            hasFilters
              ? 'Попробуйте сбросить фильтр или изменить поисковый запрос.'
              : 'Сущности появятся здесь после добавления на любую доску.'
          }
        />
      )}

      {items.length > 0 && (
        <section className="ledger-table" aria-label="Реестр сущностей">
          <div className="ledger-row ledger-columns" aria-hidden="true">
            <span>Тип</span><span>Значение</span><span>Риск</span><span />
          </div>
          {items.map((item) => (
            <div key={item.id} className="ledger-row group">
              <Link href={`/entities/${item.id}`} className="contents">
                <span><Badge value={item.kind} /></span>
                <span className="min-w-0">
                  <span className="block truncate font-mono text-sm text-white">{item.value}</span>
                  <span className="mt-1 block text-xs text-zinc-500">
                    {item.lastEnrichedAt ? new Date(item.lastEnrichedAt).toLocaleString('ru') : 'Ещё не проверялось'}
                  </span>
                </span>
                <span className="font-mono text-xs text-zinc-300">Риск {item.riskScore.toFixed(1)}</span>
              </Link>
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  disabled={deleteEntityMut.isPending}
                  onClick={() => {
                    if (window.confirm(`Удалить «${item.value}» из реестра?`)) {
                      deleteEntityMut.mutate(item.id);
                    }
                  }}
                  title="Удалить из реестра"
                  aria-label={`Удалить ${item.value}`}
                  className="rounded-md p-1.5 text-zinc-500 opacity-60 transition hover:bg-rose-500/15 hover:text-rose-300 group-hover:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                <Link
                  href={`/entities/${item.id}`}
                  aria-label={`Открыть досье ${item.value}`}
                  className="rounded-md p-1.5 text-[#98aee2] transition hover:bg-white/[0.06] hover:text-white max-sm:hidden"
                >
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          ))}
        </section>
      )}

      {entities.hasNextPage && (
        <div className="flex justify-center pt-2">
          <Button
            variant="secondary"
            loading={entities.isFetchingNextPage}
            onClick={() => void entities.fetchNextPage()}
          >
            Загрузить ещё
          </Button>
        </div>
      )}
    </div>
  );
}
