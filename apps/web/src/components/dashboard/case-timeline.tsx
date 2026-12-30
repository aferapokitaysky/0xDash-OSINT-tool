import { CalendarClock, CircleDot } from 'lucide-react';
import { ApiError, TimelineEvent } from '@/lib/api';
import { Skeleton } from '@/components/ui/primitives';

interface CaseTimelineProps {
  events?: TimelineEvent[];
  loading?: boolean;
  error?: Error | null;
}

function eventTone(event: TimelineEvent) {
  if (event.severity === 'CRITICAL' || event.severity === 'HIGH') return 'bg-rose-400';
  if (event.severity === 'MEDIUM') return 'bg-amber-300';
  return 'bg-[#6c8cd5]';
}

export function CaseTimeline({ events, loading, error }: CaseTimelineProps) {
  const feedUnavailable = error instanceof ApiError && error.status === 404;

  return (
    <section className="glass-panel mt-5 p-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-4">
        <div>
          <p className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#98aee2]">
            Хронология кейса
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-white">Таймлайн</h2>
          <p className="mt-1.5 max-w-2xl text-xs leading-5 text-zinc-400">
            Улики, результаты обогащения и действия аналитиков в хронологическом порядке.
          </p>
        </div>
        <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">UTC</span>
      </div>

      {loading && (
        <div className="mt-5 space-y-3">
          {[1, 2, 3].map((index) => (
            <Skeleton key={index} className="h-14" />
          ))}
        </div>
      )}

      {feedUnavailable && (
        <div className="mt-5 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-4 py-3.5 text-xs text-zinc-300">
          <p className="font-medium text-amber-200">Лента событий подключается</p>
          <p className="mt-1 text-zinc-400">
            События появятся автоматически по мере поступления данных по расследованию.
          </p>
        </div>
      )}

      {!loading && !error && !events?.length && (
        <div className="mt-5 flex items-center gap-3 rounded-xl border border-white/[0.07] bg-[#141416] px-4 py-4 text-xs text-zinc-400">
          <CalendarClock className="h-4 w-4 text-[#98aee2]" />
          Событий по этому расследованию пока нет.
        </div>
      )}

      {!loading && !!events?.length && (
        <ol className="mt-5 border-l border-white/[0.1] pl-5">
          {events.map((event) => (
            <li className="relative pb-5 last:pb-0" key={event.id}>
              <span
                className={`absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-[#18181b] ${eventTone(event)}`}
              />
              <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <p className="text-xs font-medium text-zinc-100">{event.title}</p>
                <time className="font-mono text-[10px] text-zinc-500" dateTime={event.occurredAt}>
                  {new Intl.DateTimeFormat('ru-RU', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }).format(new Date(event.occurredAt))}
                </time>
              </div>
              {event.summary && (
                <p className="mt-1 text-xs leading-5 text-zinc-400">{event.summary}</p>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                {event.source && (
                  <span className="inline-flex items-center gap-1">
                    <CircleDot className="h-3 w-3" />
                    {event.source}
                  </span>
                )}
                {event.actor && <span>{event.actor.displayName}</span>}
              </div>
            </li>
          ))}
        </ol>
      )}

      {!feedUnavailable && !!error && (
        <p className="mt-5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          Не удалось загрузить таймлайн: {error.message}
        </p>
      )}
    </section>
  );
}
