'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ExternalLink, FileSearch, Network, RefreshCw, Sparkles, Wifi } from 'lucide-react';
import { safeHttpUrl } from '@/lib/utils';
import { api } from '@/lib/api';
import { useEnrichmentUpdates } from '@/lib/realtime';
import { Badge, Button, EmptyState, QueryError, SeverityBadge, Skeleton } from '@/components/ui/primitives';

export default function EntityDossierPage() {
  const params = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [forceRefresh, setForceRefresh] = useState(false);
  const [expandedResultId, setExpandedResultId] = useState<string | null>(null);
  const dossier = useQuery({ queryKey: ['entity', params.id], queryFn: () => api.entity(params.id) });

  const { updates, connected } = useEnrichmentUpdates(params.id, {
    onProviderCompleted: () => {
      queryClient.invalidateQueries({ queryKey: ['entity', params.id] });
    },
    onCompleted: () => {
      queryClient.invalidateQueries({ queryKey: ['entity', params.id] });
    },
  });

  const completedJobIds = new Set(
    updates
      .filter((u) => Boolean(u.completedAt) || u.status === 'completed' || u.status === 'partial' || u.status === 'failed')
      .map((u) => u.jobId),
  );
  const latestProgress = [...updates].reverse().find((u) => typeof u.completed === 'number' && typeof u.total === 'number');
  const isRunning = Boolean(
    latestProgress && !completedJobIds.has(latestProgress.jobId) && latestProgress.completed! < latestProgress.total!,
  );

  const enrich = useMutation({
    mutationFn: () => api.enrich(params.id, undefined, forceRefresh),
  });

  if (dossier.isLoading) {
    return (
      <div className="mx-auto max-w-6xl space-y-5">
        <Skeleton className="h-32" />
        <Skeleton className="h-80" />
      </div>
    );
  }
  if (dossier.isError) return <QueryError error={dossier.error} onRetry={() => void dossier.refetch()} />;
  if (!dossier.data) {
    return <EmptyState title="Сущность недоступна" description="Возможно, запись удалена или к ней нет доступа." />;
  }

  const data = dossier.data;

  return (
    <div className="mx-auto max-w-6xl animate-fade-up space-y-6 pb-12">
      <header className="glass-panel flex flex-col justify-between gap-5 p-6 md:flex-row md:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge value={data.entity.kind} />
            <span className="text-xs text-zinc-500">Досье сущности</span>
          </div>
          <h1 className="mt-3 break-all font-mono text-2xl font-semibold text-white md:text-3xl">
            {data.entity.value}
          </h1>
          <div className="mt-3 flex flex-wrap gap-5 text-xs text-zinc-400">
            <span>
              Риск: <b className="font-mono text-zinc-100">{data.entity.riskScore.toFixed(1)}</b>
            </span>
            <span>
              Последняя проверка:{' '}
              <b className="text-zinc-200">
                {data.entity.lastEnrichedAt ? new Date(data.entity.lastEnrichedAt).toLocaleString('ru') : 'Не выполнялась'}
              </b>
            </span>
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] ${
                connected ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/5 text-zinc-500'
              }`}
            >
              <Wifi className="h-3 w-3" /> {connected ? 'Live WS' : 'Офлайн'}
            </span>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-zinc-400">
              <input
                type="checkbox"
                checked={forceRefresh}
                onChange={(e) => setForceRefresh(e.target.checked)}
                className="rounded border-white/20 bg-transparent"
              />
              <RefreshCw className="h-3 w-3" /> Без кэша
            </label>
          </div>
          <Button onClick={() => enrich.mutate()} loading={enrich.isPending || Boolean(isRunning)}>
            <Sparkles className="h-3.5 w-3.5" />{' '}
            {isRunning
              ? `Обогащение ${latestProgress!.completed}/${latestProgress!.total}…`
              : 'Проверить снова'}
          </Button>
        </div>
      </header>

      {enrich.isError && (
        <QueryError error={enrich.error instanceof Error ? enrich.error : new Error('Не удалось запустить обогащение')} />
      )}

      <div className="grid gap-5 lg:grid-cols-[1.35fr_.65fr]">
        <section className="glass-panel p-5">
          <div className="flex items-center gap-2.5 border-b border-white/[0.07] pb-4">
            <FileSearch className="h-4 w-4 text-zinc-400" />
            <h2 className="text-sm font-semibold text-white">Находки и сигналы ({data.findings.length})</h2>
          </div>
          {data.findings.length === 0 ? (
            <div className="mt-5">
              <EmptyState
                title="Находок пока нет"
                description="Провайдеры не вернули риск-сигналов или проверка ещё выполняется."
              />
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {data.findings.map((finding) => (
                <article key={finding.id} className="rounded-xl border border-white/[0.07] bg-[#141416] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <SeverityBadge severity={finding.severity} />
                    <span className="font-mono text-[10px] text-zinc-500">
                      {finding.source} · {Math.round(finding.confidence * 100)}%
                    </span>
                  </div>
                  <h3 className="mt-3 text-sm font-medium text-white">{finding.title}</h3>
                  <p className="mt-1.5 text-xs leading-5 text-zinc-400">{finding.description}</p>
                  <div className="mt-3 flex items-center justify-between text-[11px] text-zinc-500">
                    <span>{new Date(finding.observedAt).toLocaleString('ru')}</span>
                    {safeHttpUrl(finding.sourceUrl) && (
                      <a
                        href={safeHttpUrl(finding.sourceUrl)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-zinc-300 hover:text-white"
                      >
                        Источник <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <aside className="space-y-5">
          <section className="glass-panel p-5">
            <h2 className="border-b border-white/[0.07] pb-3 text-sm font-semibold text-white">
              Ответы провайдеров ({data.results.length})
            </h2>
            <div className="mt-3 space-y-3">
              {data.results.length === 0 ? (
                <p className="text-xs text-zinc-500">Результатов пока нет.</p>
              ) : (
                data.results.map((result) => {
                  const isOpen = expandedResultId === result.id;
                  return (
                    <div
                      key={result.id}
                      className="border-b border-white/[0.05] pb-3 last:border-0 last:pb-0"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedResultId(isOpen ? null : result.id)}
                        className="flex w-full items-center justify-between gap-3 text-left"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-zinc-200">{result.provider}</p>
                          <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                            {result.durationMs}ms · {new Date(result.fetchedAt).toLocaleString('ru')}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge value={result.status} />
                          <ChevronDown className={`h-3.5 w-3.5 text-zinc-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                        </div>
                      </button>
                      {isOpen && (
                        <div className="mt-2.5 overflow-x-auto rounded-lg border border-white/[0.07] bg-[#141416] p-2.5">
                          {result.error ? (
                            <p className="font-mono text-[11px] text-rose-300">{result.error}</p>
                          ) : (
                            <pre className="max-h-60 overflow-auto font-mono text-[10.5px] leading-4 text-zinc-300">
                              {JSON.stringify(result.data ?? {}, null, 2)}
                            </pre>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <section className="glass-panel p-5">
            <div className="flex items-center gap-2 border-b border-white/[0.07] pb-3">
              <Network className="h-4 w-4 text-zinc-400" />
              <h2 className="text-sm font-semibold text-white">Связи ({data.relations.length})</h2>
            </div>
            <div className="mt-3 space-y-3">
              {data.relations.length === 0 ? (
                <p className="text-xs text-zinc-500">Связей пока нет.</p>
              ) : (
                data.relations.map((relation) => (
                  <div key={relation.id} className="border-l-2 border-white/15 pl-3">
                    <p className="text-xs font-medium text-zinc-200">{relation.relation.replaceAll('_', ' ')}</p>
                    <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                      {relation.entity?.id && relation.entity?.value ? (
                        <>
                          <Link
                            href={`/entities/${relation.entity.id}`}
                            className="text-[#98aee2] hover:underline"
                          >
                            {relation.entity.value}
                          </Link>
                          {' · '}
                        </>
                      ) : relation.entity?.value ? (
                        `${relation.entity.value} · `
                      ) : (
                        ''
                      )}
                      {relation.sourceName} · {Math.round(relation.confidence * 100)}%
                    </p>
                  </div>
                ))
              )}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
