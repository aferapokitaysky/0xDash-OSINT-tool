'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Database,
  FileText,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  Server,
  Sparkles,
  StickyNote,
  X,
} from 'lucide-react';
import { api, type SearchHit } from '@/lib/api';
import { useAuth } from '@/components/providers';
import { Badge, Button, SeverityBadge } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

type SearchCategory = '' | SearchHit['type'];

const CATEGORIES: Array<{ value: SearchCategory; label: string }> = [
  { value: '', label: 'Все' },
  { value: 'investigation', label: 'Доски' },
  { value: 'entity', label: 'Сущности' },
  { value: 'finding', label: 'Находки' },
  { value: 'provider_result', label: 'Ответы провайдеров' },
  { value: 'note', label: 'Заметки' },
];

const TYPE_META: Record<
  SearchHit['type'],
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  investigation: { label: 'Доска', icon: Layers },
  entity: { label: 'Сущность', icon: Database },
  finding: { label: 'Находка', icon: AlertTriangle },
  provider_result: { label: 'Провайдер', icon: Server },
  note: { label: 'Заметка', icon: StickyNote },
};

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function HighlightedText({ text, query }: { text: string; query: string }) {
  const trimmed = query.trim().slice(0, 200);
  if (!trimmed) return <>{text}</>;
  const tokens = trimmed
    .split(/\s+/)
    .filter((t) => t.length >= 2)
    .slice(0, 10)
    .map(escapeRegExp);
  if (tokens.length === 0) return <>{text}</>;

  const regex = new RegExp(`(${tokens.join('|')})`, 'gi');
  const parts = text.split(regex);

  return (
    <>
      {parts.map((part, idx) =>
        idx % 2 === 1 ? (
          <mark
            key={idx}
            className="rounded bg-[#6c8cd5]/30 px-0.5 text-white"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        ),
      )}
    </>
  );
}

export function GlobalSearchModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const { session } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<SearchCategory>('');
  const [reindexMessage, setReindexMessage] = useState<string | null>(null);

  const isAdmin = session?.role === 'ADMIN';

  // Focus input on open
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(timer);
  }, [open]);

  // Esc to close
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // 250ms debounce
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  const searchQuery = useQuery({
    queryKey: ['global-search', debouncedQuery, typeFilter],
    queryFn: () => api.search(debouncedQuery, typeFilter || undefined),
    enabled: open && debouncedQuery.length >= 1,
    staleTime: 10_000,
  });

  const reindexMut = useMutation({
    mutationFn: () => api.reindexSearch(),
    onSuccess: (res) => {
      setReindexMessage(`Проиндексировано записей: ${res.indexed} (${res.engine})`);
      if (debouncedQuery.length >= 1) {
        void searchQuery.refetch();
      }
    },
    onError: (err: Error) => {
      setReindexMessage(`Ошибка переиндексации: ${err.message}`);
    },
  });

  if (!open) return null;

  function handleSelectHit(hit: SearchHit) {
    onClose();
    if (hit.type === 'entity') {
      router.push(`/entities/${hit.entityId ?? hit.id}`);
      return;
    }
    if (hit.type === 'investigation' || hit.type === 'note') {
      router.push(`/investigations/${hit.investigationId ?? hit.id}`);
      return;
    }
    if (hit.investigationId) {
      router.push(`/investigations/${hit.investigationId}`);
      return;
    }
    router.push(`/entities/${hit.entityId ?? hit.id}`);
  }

  const hits = searchQuery.data?.items ?? [];
  const engine = searchQuery.data?.engine;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-[10vh] backdrop-blur-sm animate-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Глобальный поиск"
        className="wb-card animate-scale-up flex max-h-[78vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121216] shadow-[0_24px_80px_-16px_rgba(0,0,0,0.85)]"
      >
        {/* Search Header */}
        <div className="flex items-center gap-3 border-b border-white/[0.08] px-4 py-3.5">
          {searchQuery.isFetching ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#6c8cd5]" />
          ) : (
            <Search className="h-4 w-4 shrink-0 text-zinc-400" />
          )}
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск по доскам, сущностям, находкам, ответам провайдеров и заметкам…"
            className="w-full bg-transparent text-sm text-white outline-none placeholder:text-zinc-500"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded-md p-1 text-zinc-500 transition hover:bg-white/[0.06] hover:text-zinc-200"
              aria-label="Очистить запрос"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/[0.08] bg-[#18181b] px-2 py-1 font-mono text-[10px] text-zinc-400 transition hover:border-white/20 hover:text-white"
          >
            ESC
          </button>
        </div>

        {/* Category Filter Pills & Engine Status */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#18181b]/50 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.value || 'all'}
                type="button"
                onClick={() => setTypeFilter(cat.value)}
                className={cn(
                  'rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors',
                  typeFilter === cat.value
                    ? 'border-[#6c8cd5]/45 bg-[#6c8cd5]/15 text-white'
                    : 'border-transparent text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200',
                )}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {engine && (
              <Badge
                value={engine === 'opensearch' ? 'Быстрый индекс' : 'Базовый поиск'}
                className={
                  engine === 'opensearch'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                }
              />
            )}
            {searchQuery.data && (
              <span className="font-mono text-[11px] text-zinc-400">
                Найдено: {searchQuery.data.total}
              </span>
            )}
          </div>
        </div>

        {/* Results Body */}
        <div className="wb-scroll flex-1 overflow-y-auto p-3">
          {reindexMessage && (
            <div className="mb-3 flex items-center justify-between rounded-lg border border-[#6c8cd5]/30 bg-[#6c8cd5]/10 px-3 py-2 text-xs text-[#98aee2]">
              <span>{reindexMessage}</span>
              <button
                type="button"
                onClick={() => setReindexMessage(null)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {debouncedQuery.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.08] bg-[#18181b] text-[#6c8cd5]">
                <Sparkles className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-zinc-200">
                Полнотекстовый поиск по платформе 0xDash
              </p>
              <p className="mt-1 max-w-sm text-xs text-zinc-500">
                Введите IP, домен, email, хэш, название доски или фрагмент ответа провайдера.
              </p>
            </div>
          ) : searchQuery.isLoading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin text-[#6c8cd5]" />
              <span>Выполняется поиск…</span>
            </div>
          ) : searchQuery.isError ? (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
              Не удалось выполнить поиск: {searchQuery.error.message}
            </div>
          ) : hits.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <FileText className="mb-2.5 h-8 w-8 text-zinc-600" />
              <p className="text-sm font-medium text-zinc-300">Ничего не найдено</p>
              <p className="mt-1 text-xs text-zinc-500">
                По запросу &laquo;{debouncedQuery}&raquo; совпадений не обнаружено.
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {hits.map((hit) => {
                const meta = TYPE_META[hit.type] ?? { label: hit.type, icon: FileText };
                const Icon = meta.icon;

                return (
                  <button
                    key={`${hit.type}-${hit.id}`}
                    type="button"
                    onClick={() => handleSelectHit(hit)}
                    className="group flex w-full items-start gap-3 rounded-xl border border-transparent bg-[#18181b]/60 p-3 text-left transition hover:border-[#6c8cd5]/40 hover:bg-[#202026]"
                  >
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#121216] text-zinc-400 transition group-hover:border-[#6c8cd5]/40 group-hover:text-[#98aee2]">
                      <Icon className="h-4 w-4" />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-white">
                          <HighlightedText text={hit.title} query={debouncedQuery} />
                        </span>
                        <Badge value={meta.label} />
                        {hit.kind && (
                          <Badge
                            value={hit.kind}
                            className="border-[#6c8cd5]/30 bg-[#6c8cd5]/10 text-[#98aee2]"
                          />
                        )}
                        {hit.severity && <SeverityBadge severity={hit.severity} />}
                      </div>

                      {hit.snippet && (
                        <p className="line-clamp-2 text-xs leading-5 text-zinc-400">
                          <HighlightedText text={hit.snippet} query={debouncedQuery} />
                        </p>
                      )}

                      {hit.createdAt && (
                        <p className="font-mono text-[10px] text-zinc-500">
                          {new Date(hit.createdAt).toLocaleString('ru')}
                        </p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/[0.08] bg-[#18181b]/60 px-4 py-2.5 text-[11px] text-zinc-500">
          <span>Кликните по результату для перехода</span>
          {isAdmin && (
            <Button
              variant="secondary"
              loading={reindexMut.isPending}
              onClick={() => reindexMut.mutate()}
              className="px-2.5 py-1 text-[11px]"
            >
              <RefreshCw className="h-3 w-3" />
              Переиндексировать
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
