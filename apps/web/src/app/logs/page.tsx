'use client';

import { useQuery } from '@tanstack/react-query';
import { Clock3, Fingerprint } from 'lucide-react';
import { api } from '@/lib/api';
import { formatAuditEvent } from '@/lib/audit-format';
import { EmptyState, QueryError, Skeleton } from '@/components/ui/primitives';

export default function LogsPage() {
  const activity = useQuery({ queryKey: ['activity'], queryFn: () => api.activity() });

  return (
    <div className="mx-auto max-w-6xl animate-fade-up space-y-6 pb-12">
      <header className="ledger-heading">
        <p className="eyebrow">Журнал действий</p>
        <h1 className="mt-1.5 text-3xl font-semibold tracking-tight text-white">Журнал аудита</h1>
        <p className="mt-1.5 max-w-2xl text-xs leading-5 text-zinc-400">
          Хронология всех действий в системе: создание досок, добавление индикаторов, запуск OSINT-проверок, трассировка криптопереводов и работа с AI.
        </p>
      </header>

      <section className="glass-panel p-5">
        <div className="flex items-center gap-2.5 border-b border-white/[0.07] pb-4">
          <Fingerprint className="h-4 w-4 text-zinc-400" />
          <h2 className="text-sm font-semibold text-white">История событий</h2>
        </div>

        {activity.isLoading && (
          <div className="mt-4 space-y-2.5">
            {[1, 2, 3, 4].map((x) => (
              <Skeleton key={x} className="h-14" />
            ))}
          </div>
        )}
        {activity.isError && (
          <div className="mt-4">
            <QueryError error={activity.error} />
          </div>
        )}
        {!activity.isLoading && !activity.isError && !activity.data?.items.length && (
          <div className="mt-4">
            <EmptyState
              title="Событий пока нет"
              description="Записи появятся автоматически при работе с досками, обогащением и файлами."
            />
          </div>
        )}

        {activity.data?.items.length ? (
          <div className="mt-2 divide-y divide-white/[0.06]">
            {activity.data.items.map((record) => {
              const fmt = formatAuditEvent(record);
              return (
                <article key={record.id} className="flex items-center gap-3.5 py-3.5">
                  <Clock3 className="h-4 w-4 shrink-0 text-zinc-500" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold ${fmt.badgeClass}`}
                      >
                        {fmt.category}
                      </span>
                      <span className="text-xs font-medium text-zinc-100">{fmt.title}</span>
                      <span className="text-[11px] text-zinc-500">
                        · {record.actor?.displayName || 'Система'}
                      </span>
                    </div>
                    {fmt.detail && (
                      <p className="mt-1 truncate font-mono text-[11px] text-zinc-500">
                        {fmt.detail}
                      </p>
                    )}
                  </div>
                  <time className="shrink-0 font-mono text-[11px] text-zinc-500">
                    {new Date(record.createdAt).toLocaleString('ru')}
                  </time>
                </article>
              );
            })}
          </div>
        ) : null}
      </section>
    </div>
  );
}
