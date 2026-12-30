'use client';

import React, { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertTriangle, Check, Eraser, Loader2, ShieldAlert, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/components/providers';
import { Button, QueryError } from '@/components/ui/primitives';

export function SmartCleanupModal({
  investigationId,
  onCleaned,
  onClose,
}: {
  investigationId: string;
  onCleaned: (summary: string) => void;
  onClose: () => void;
}) {
  const { session } = useAuth();
  const isAdmin = session?.role === 'ADMIN';

  const [deduplicateResults, setDeduplicateResults] = useState(true);
  const [removeFailedResults, setRemoveFailedResults] = useState(true);
  const [pruneGraphGhosts, setPruneGraphGhosts] = useState(true);
  const [pruneOrphans, setPruneOrphans] = useState(false);

  const previewQuery = useQuery({
    queryKey: ['board-cleanup-preview', investigationId],
    queryFn: () =>
      api.cleanupBoard(investigationId, {
        dryRun: true,
        deduplicateResults: true,
        removeFailedResults: true,
        pruneGraphGhosts: true,
        pruneOrphans: true,
      }),
    staleTime: 0,
  });

  const executeMut = useMutation({
    mutationFn: () =>
      api.cleanupBoard(investigationId, {
        dryRun: false,
        deduplicateResults,
        removeFailedResults,
        pruneGraphGhosts,
        pruneOrphans: isAdmin && pruneOrphans,
      }),
    onSuccess: (res) => {
      const parts: string[] = [];
      if (res.deduplicatedResults > 0) parts.push(`-${res.deduplicatedResults} дублей`);
      if (res.removedFailedResults > 0) parts.push(`-${res.removedFailedResults} ошибок`);
      if (res.prunedGraphKeys > 0) parts.push(`-${res.prunedGraphKeys} призраков`);
      if (res.prunedManualEdges > 0) parts.push(`-${res.prunedManualEdges} битых связей`);
      if (res.prunedOrphanedEntities > 0) parts.push(`-${res.prunedOrphanedEntities} сирот в БД`);
      onCleaned(parts.length > 0 ? `Умная очистка выполнена: ${parts.join(', ')}` : 'Выбранные категории уже чистые');
      onClose();
    },
  });

  const p = previewQuery.data;
  const selectedTotal = p
    ? (deduplicateResults ? p.deduplicatedResults : 0) +
      (removeFailedResults ? p.removedFailedResults : 0) +
      (pruneGraphGhosts ? p.prunedGraphKeys + p.prunedManualEdges : 0) +
      (isAdmin && pruneOrphans ? p.prunedOrphanedEntities : 0)
    : 0;

  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClose}
    >
      <div
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="wb-card animate-scale-up w-full max-w-lg overflow-hidden rounded-2xl border border-white/[0.1] bg-[#131318]/98 shadow-[0_24px_80px_rgba(0,0,0,0.88)]"
      >
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/12 text-emerald-300">
              <Eraser className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">Умная очистка доски и БД</h2>
              <p className="text-[11px] text-zinc-500">Предпросмотр перед удалением — живые карточки не затрагиваются</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-5 text-xs">
          {previewQuery.isLoading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin text-[#6c8cd5]" />
              <span>Сканирую граф и базу данных…</span>
            </div>
          ) : previewQuery.isError ? (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-rose-300">
              Не удалось выполнить анализ доски.
            </div>
          ) : p ? (
            <>
              <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 transition hover:border-white/[0.14]">
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={deduplicateResults}
                    onChange={(e) => setDeduplicateResults(e.target.checked)}
                    className="mt-0.5 rounded border-white/20 accent-[#6c8cd5]"
                  />
                  <div>
                    <div className="font-medium text-zinc-100">Дубликаты отчётов провайдеров</div>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      Оставляет только самый свежий отчёт по каждому провайдеру на карточке.
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-white/[0.07] px-2 py-0.5 font-mono text-[10.5px] text-zinc-200">
                  {p.deduplicatedResults}
                </span>
              </label>

              <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 transition hover:border-white/[0.14]">
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={removeFailedResults}
                    onChange={(e) => setRemoveFailedResults(e.target.checked)}
                    className="mt-0.5 rounded border-white/20 accent-[#6c8cd5]"
                  />
                  <div>
                    <div className="font-medium text-zinc-100">Ошибочные и пустые отчёты (ERROR / NOT_FOUND)</div>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      Убирает пустые карточки ошибок таймаутов и недоступных API.
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-white/[0.07] px-2 py-0.5 font-mono text-[10.5px] text-zinc-200">
                  {p.removedFailedResults}
                </span>
              </label>

              <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 transition hover:border-white/[0.14]">
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={pruneGraphGhosts}
                    onChange={(e) => setPruneGraphGhosts(e.target.checked)}
                    className="mt-0.5 rounded border-white/20 accent-[#6c8cd5]"
                  />
                  <div>
                    <div className="font-medium text-zinc-100">Мёртвые координаты и битые связи графа</div>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      Чистит устаревшие ключи позиций, цветов, пустых кластеров и оборванных стрелок.
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-white/[0.07] px-2 py-0.5 font-mono text-[10.5px] text-zinc-200">
                  {p.prunedGraphKeys + p.prunedManualEdges}
                </span>
              </label>

              {isAdmin && (
                <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.05] p-3 transition hover:border-amber-500/40">
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={pruneOrphans}
                      onChange={(e) => setPruneOrphans(e.target.checked)}
                      className="mt-0.5 rounded border-white/20 accent-amber-400"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-medium text-amber-200">
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                        Осиротевшие сущности в БД (не привязаны ни к одной доске)
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-400">
                        Удалит из базы сущности, оставшиеся после удаления старых досок. Выключено по умолчанию для безопасности.
                      </p>
                      {p.orphanSamples && p.orphanSamples.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {p.orphanSamples.slice(0, 5).map((s, idx) => (
                            <span
                              key={idx}
                              className="max-w-[160px] truncate rounded bg-black/30 px-1.5 py-0.5 font-mono text-[9.5px] text-zinc-300"
                            >
                              {s.kind}: {s.value}
                            </span>
                          ))}
                          {p.prunedOrphanedEntities > 5 && (
                            <span className="font-mono text-[9.5px] text-zinc-500">
                              +{p.prunedOrphanedEntities - 5} ещё
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-amber-500/20 px-2 py-0.5 font-mono text-[10.5px] text-amber-200">
                    {p.prunedOrphanedEntities}
                  </span>
                </label>
              )}

              <div className="flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/[0.04] px-3 py-2 text-[11px] text-zinc-300">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span>
                  Удаление выбранных записей из БД необратимо. Активные карточки, заметки, кластеры и связи на ваших досках сохранятся.
                </span>
              </div>

              {executeMut.isError && (
                <QueryError error={executeMut.error instanceof Error ? executeMut.error : new Error('Не удалось выполнить очистку')} />
              )}

              {selectedTotal === 0 && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3 py-2 text-emerald-300">
                  <Check className="h-3.5 w-3.5" />
                  <span>В выбранных категориях мусора не обнаружено!</span>
                </div>
              )}
            </>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3.5 py-2 text-xs text-zinc-400 transition hover:bg-white/10 hover:text-white"
            >
              Отмена
            </button>
            <Button
              variant="primary"
              disabled={selectedTotal === 0 || executeMut.isPending}
              loading={executeMut.isPending}
              onClick={() => executeMut.mutate()}
            >
              <Eraser className="h-3.5 w-3.5" />
              Очистить выбранное ({selectedTotal})
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
