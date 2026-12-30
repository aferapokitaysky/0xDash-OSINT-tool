'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Search, X } from 'lucide-react';
import { api, type Entity, type EntityKind } from '@/lib/api';
import { Badge, Button, EmptyState, GlassSelect, QueryError, Skeleton } from '@/components/ui/primitives';

const kinds: EntityKind[] = ['IP', 'DOMAIN', 'URL', 'EMAIL', 'HASH', 'USERNAME', 'PHONE', 'CRYPTO_WALLET', 'ASN', 'PERSON', 'COMPANY', 'SOCIAL_PROFILE'];

export default function EntitiesPage() {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [kind, setKind] = useState<string>('ALL');
  const [extraItems, setExtraItems] = useState<Entity[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const buildQueryStr = (cursor?: string | null) => {
    const params = new URLSearchParams();
    params.set('limit', '50');
    if (debouncedQuery) params.set('q', debouncedQuery);
    if (kind !== 'ALL') params.set('kind', kind);
    if (cursor) params.set('cursor', cursor);
    return `?${params.toString()}`;
  };

  const entities = useQuery({
    queryKey: ['entities', debouncedQuery, kind],
    queryFn: () => api.entities(buildQueryStr()),
  });

  useEffect(() => {
    setExtraItems([]);
    setNextCursor(entities.data?.nextCursor ?? null);
  }, [entities.data, debouncedQuery, kind]);

  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await api.entities(buildQueryStr(nextCursor));
      setExtraItems((prev) => {
        const seen = new Set([...(entities.data?.items ?? []).map((i) => i.id), ...prev.map((i) => i.id)]);
        return [...prev, ...page.items.filter((i) => !seen.has(i.id))];
      });
      setNextCursor(page.nextCursor ?? null);
    } finally {
      setLoadingMore(false);
    }
  }

  const items = [...(entities.data?.items ?? []), ...extraItems];
  const totalCount = entities.data?.total ?? items.length;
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
        {!entities.isLoading && (
          <span className="rounded-lg border border-white/[0.08] bg-[#18181b] px-2.5 py-1 font-mono text-[11px] text-zinc-400">
            Найдено: {totalCount}
          </span>
        )}
      </header>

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
        <GlassSelect value={kind} onChange={setKind} options={kindOptions} ariaLabel="Фильтр по типу сущности" />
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
            <Link href={`/entities/${item.id}`} key={item.id} className="ledger-row">
              <span><Badge value={item.kind} /></span>
              <span className="min-w-0">
                <span className="block truncate font-mono text-sm text-white">{item.value}</span>
                <span className="mt-1 block text-xs text-zinc-500">
                  {item.lastEnrichedAt ? new Date(item.lastEnrichedAt).toLocaleString('ru') : 'Ещё не проверялось'}
                </span>
              </span>
              <span className="font-mono text-xs text-zinc-300">Риск {item.riskScore.toFixed(1)}</span>
              <ArrowUpRight className="h-4 w-4 text-[#98aee2] max-sm:hidden" aria-hidden="true" />
            </Link>
          ))}
        </section>
      )}

      {nextCursor && (
        <div className="flex justify-center pt-2">
          <Button variant="secondary" loading={loadingMore} onClick={() => void loadMore()}>
            Загрузить ещё
          </Button>
        </div>
      )}
    </div>
  );
}
