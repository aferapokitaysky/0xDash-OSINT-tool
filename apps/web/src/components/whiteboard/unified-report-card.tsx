'use client';

import React from 'react';
import { ChevronDown, ChevronUp, Copy, Database, EyeOff, Layers, Pin, Sparkles, X } from 'lucide-react';
import type { ProviderResult } from '@/lib/api';
import type { EntityIntelSummary } from './osint-result-summary';
import { shortProviderName } from './osint-result-summary';
import { intelChipClasses } from './whiteboard-markdown';
import { flattenEntries } from './whiteboard-geometry';
import { extractTechStackFromResults } from './tech-stack-data';
import { TechStackPills } from './tech-stack-badge';
import { safeHttpUrl } from '@/lib/utils';

export interface UnifiedReportBundle {
  id: string;
  entityId: string;
  entityValue: string;
  results: ProviderResult[];
  result: ProviderResult;
  summary: EntityIntelSummary;
}

interface RepeatedField {
  field: string;
  value: string;
  providers: string[];
}

interface UnifiedReportCardProps {
  rc: UnifiedReportBundle;
  pos: { x: number; y: number };
  selected: boolean;
  dimmed: boolean;
  pinned: boolean;
  dropHover: boolean;
  accentBorderClass: string;
  clusterStyle: React.CSSProperties;
  isCollapsed: boolean;
  activeTabId: string;
  rawJsonMap: Record<string, boolean>;
  repeatedFields: RepeatedField[];
  renderHandles: (id: string) => React.ReactNode;
  pluralRu: (n: number, one: string, few: string, many: string) => string;
  onStartDrag: (e: React.PointerEvent, id: string) => void;
  onInspect: (entityId: string) => void;
  onContextMenu: (e: React.MouseEvent, id: string) => void;
  onToggleCollapse: () => void;
  onFoldToEntity: () => void;
  onSpawnFacts?: () => void;
  onRemoveIds: (ids: string[]) => void;
  onSelectTab: (tabId: string) => void;
  onSetRawJson: (resultId: string, raw: boolean) => void;
  onCopy: (text: string, label: string) => void;
}

export function UnifiedReportCard({
  rc,
  pos,
  selected,
  dimmed,
  pinned,
  dropHover,
  accentBorderClass,
  clusterStyle,
  isCollapsed,
  activeTabId,
  rawJsonMap,
  repeatedFields,
  renderHandles,
  pluralRu,
  onStartDrag,
  onInspect,
  onContextMenu,
  onToggleCollapse,
  onFoldToEntity,
  onSpawnFacts,
  onRemoveIds,
  onSelectTab,
  onSetRawJson,
  onCopy,
}: UnifiedReportCardProps) {
  const activeResult = activeTabId === 'summary' ? null : rc.results.find((r) => r.id === activeTabId) ?? null;
  const activeTab = activeResult ? activeResult.id : 'summary';
  const showRaw = activeResult ? Boolean(rawJsonMap[activeResult.id]) : false;
  const activeRows = activeResult ? flattenEntries(activeResult.data) : [];
  const totalDurationMs = rc.results.reduce((acc, r) => acc + (r.durationMs || 0), 0);
  const techStack = React.useMemo(() => extractTechStackFromResults(rc.results), [rc.results]);

  return (
    <div
      data-board-card-id={rc.id}
      onPointerDown={(e) => onStartDrag(e, rc.id)}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onInspect(rc.entityId);
      }}
      onContextMenu={(e) => onContextMenu(e, rc.id)}
      style={{ left: pos.x, top: pos.y, width: 344, ...clusterStyle }}
      className={`pointer-events-auto absolute rounded-xl wb-card transition-opacity duration-200 ${dimmed ? 'opacity-15' : 'opacity-100'} ${accentBorderClass} ${
        selected ? 'wb-card-selected z-20' : dropHover ? 'ring-2 ring-[#6c8cd5] z-20' : 'z-10'
      }`}
    >
      {pinned && (
        <span title="Закреплено при расстановке" className="absolute -right-2 -top-2 z-20 rounded-full bg-[#6c8cd5] p-1 text-white">
          <Pin className="h-3 w-3" />
        </span>
      )}
      {selected && renderHandles(rc.id)}

      {/* Header */}
      <div className={`${isCollapsed ? '' : 'border-b border-white/[0.07]'} px-3 py-2 cursor-move`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <Database className="h-3.5 w-3.5 shrink-0 text-[#98aee2]" />
            <span className="truncate text-[11.5px] font-semibold text-zinc-100">
              {rc.results.length === 1 ? shortProviderName(rc.results[0].provider) : `Сводка · ${rc.results.length} пров.`}
            </span>
            <span
              className={`shrink-0 rounded px-1 py-0.5 font-mono text-[9px] font-semibold uppercase ${
                rc.summary.okCount > 0 ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'
              }`}
            >
              {rc.summary.okCount}/{rc.summary.totalCount} OK
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-0.5" onPointerDown={(e) => e.stopPropagation()}>
            {onSpawnFacts && rc.summary.okCount > 0 && (
              <button
                type="button"
                onClick={onSpawnFacts}
                title="Вынести уникальные факты (порты, стек, SSL, DNS, угрозы) отдельными INFO-блоками на граф"
                aria-label="Вынести факты на граф"
                className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-[10px] font-medium text-sky-300 transition hover:bg-sky-500/15 hover:text-white"
              >
                <Layers className="h-3 w-3" />
                <span>На граф</span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleCollapse}
              title={isCollapsed ? 'Развернуть сводку' : 'Свернуть до одной строки'}
              className="rounded p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white"
            >
              {isCollapsed ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={onFoldToEntity}
              title="Спрятать карточку обратно в бейдж на сущности (данные сохранятся)"
              className="rounded p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white"
            >
              <EyeOff className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => onRemoveIds([rc.id])}
              title="Удалить все отчёты этой сущности с доски"
              className="rounded p-1 text-zinc-500 transition hover:bg-rose-500/15 hover:text-rose-300"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {isCollapsed ? (
          rc.summary.chips.length > 0 && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {rc.summary.chips.map((chip) => (
                <span
                  key={chip.id}
                  title={chip.title ?? chip.label}
                  className={`inline-flex max-w-[120px] items-center truncate rounded border px-1.5 py-0.5 font-mono text-[9.5px] ${intelChipClasses(chip.tone)}`}
                >
                  {chip.label}
                </span>
              ))}
            </div>
          )
        ) : (
          <>
            <div className="mt-0.5 flex items-center justify-between font-mono text-[9.5px] text-zinc-500">
              <span className="truncate">{rc.entityValue}</span>
              <span className="shrink-0">{totalDurationMs}ms</span>
            </div>
            <div className="wb-scroll mt-2 flex items-center gap-1 overflow-x-auto pb-0.5" onPointerDown={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => onSelectTab('summary')}
                className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[10px] font-medium transition ${
                  activeTab === 'summary'
                    ? 'bg-[#6c8cd5]/25 text-white border border-[#6c8cd5]/45'
                    : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200 border border-transparent'
                }`}
              >
                <Sparkles className="h-2.5 w-2.5 text-[#98aee2]" />
                <span>Главное</span>
              </button>
              {rc.results.map((res) => {
                const isTabActive = activeTab === res.id;
                return (
                  <div
                    key={res.id}
                    className={`inline-flex shrink-0 items-center rounded-md border text-[10px] transition ${
                      isTabActive
                        ? 'border-white/20 bg-white/[0.12] text-white font-medium'
                        : 'border-transparent text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectTab(res.id)}
                      className="flex items-center gap-1 px-2 py-1"
                      title={`${res.provider} (${res.status}) · ${res.durationMs}ms`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          res.status === 'OK' ? 'bg-emerald-400' : res.status === 'ERROR' ? 'bg-rose-400' : 'bg-zinc-500'
                        }`}
                      />
                      <span>{shortProviderName(res.provider)}</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveIds([`res-${res.id}`]);
                      }}
                      title={`Удалить отчёт ${res.provider}`}
                      className="pr-1.5 pl-0.5 py-1 text-zinc-500 hover:text-rose-300"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Body */}
      {!isCollapsed && (
        <>
          <div className="wb-scroll max-h-[205px] overflow-y-auto px-3 py-2 text-[11px] select-none">
            {activeTab === 'summary' ? (
              <div className="space-y-2">
                {(() => {
                  const safeAvatar = safeHttpUrl(rc.summary.avatarUrl);
                  return safeAvatar ? (
                    <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/30 p-1.5">
                      <img src={safeAvatar} alt={rc.entityValue} referrerPolicy="no-referrer" className="h-9 w-9 rounded-full object-cover border border-white/15" loading="lazy" />
                      <div className="min-w-0">
                        <div className="truncate text-[11px] font-medium text-white">{rc.entityValue}</div>
                        <div className="truncate font-mono text-[9.5px] text-zinc-400">Найден аватар профиля</div>
                      </div>
                    </div>
                  ) : null;
                })()}
                {(() => {
                  const safeShot = safeHttpUrl(rc.summary.screenshotUrl);
                  return safeShot ? (
                    <a href={safeShot} target="_blank" rel="noopener noreferrer" onPointerDown={(e) => e.stopPropagation()} className="block overflow-hidden rounded-lg border border-white/10 bg-black/40">
                      <img src={safeShot} alt={rc.entityValue} referrerPolicy="no-referrer" className="h-24 w-full object-cover object-top" loading="lazy" />
                    </a>
                  ) : null;
                })()}
                {techStack.length > 0 && (
                  <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-2 space-y-1.5" onPointerDown={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-wider text-zinc-500">
                      <span>Технологии</span>
                      <span className="text-zinc-400">{techStack.length}</span>
                    </div>
                    <TechStackPills items={techStack} max={8} />
                  </div>
                )}
                {rc.summary.chips.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {rc.summary.chips.map((chip) => (
                      <span
                        key={chip.id}
                        title={chip.title ?? chip.label}
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium ${intelChipClasses(chip.tone)}`}
                      >
                        {chip.label}
                      </span>
                    ))}
                  </div>
                )}
                {rc.summary.highlights.length === 0 ? (
                  <p className="py-2 text-center text-[11px] text-zinc-500">Нет ключевых фактов — откройте вкладку провайдера сверху</p>
                ) : (
                  <dl className="space-y-1.5">
                    {rc.summary.highlights.map((h, idx) => (
                      <div key={`${h.key}-${idx}`} className="group/row flex items-start justify-between gap-2 border-b border-white/[0.05] pb-1.5 last:border-0">
                        <div className="min-w-0 flex-1">
                          <dt className="flex items-center gap-1.5 font-mono text-[9.5px] text-zinc-500">
                            <span className="truncate">{h.label}</span>
                            <span className="shrink-0 rounded bg-white/[0.05] px-1 text-[8.5px] text-zinc-400">
                              {shortProviderName(h.provider)}
                            </span>
                          </dt>
                          <dd className="mt-0.5 break-all font-mono text-[11px] text-zinc-100">
                            {(() => {
                              const safeHref = safeHttpUrl(h.href);
                              return safeHref ? (
                                <a
                                  href={safeHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  className="text-[#98aee2] underline decoration-[#6c8cd5]/50 hover:text-white"
                                >
                                  {h.value}
                                </a>
                              ) : (
                                h.value
                              );
                            })()}
                          </dd>
                        </div>
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => onCopy(h.href ?? h.value, h.label)}
                          title="Скопировать значение"
                          className="mt-0.5 shrink-0 rounded p-1 text-zinc-500 opacity-0 transition hover:bg-white/10 hover:text-white group-hover/row:opacity-100"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            ) : activeResult ? (
              <div>
                <div className="mb-2 flex items-center justify-between text-[10px]" onPointerDown={(e) => e.stopPropagation()}>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onSetRawJson(activeResult.id, false)}
                      className={`pb-0.5 transition ${!showRaw ? 'border-b border-zinc-200 text-zinc-100 font-medium' : 'text-zinc-500 hover:text-zinc-300'}`}
                    >
                      Structured
                    </button>
                    <button
                      type="button"
                      onClick={() => onSetRawJson(activeResult.id, true)}
                      className={`pb-0.5 transition ${showRaw ? 'border-b border-zinc-200 text-zinc-100 font-medium' : 'text-zinc-500 hover:text-zinc-300'}`}
                    >
                      Raw JSON
                    </button>
                  </div>
                  <span className="font-mono text-[9.5px] text-zinc-500">
                    {activeResult.durationMs}ms · {activeRows.length} пол.
                  </span>
                </div>
                {activeResult.error ? (
                  <p className="font-mono text-[10px] text-rose-300/90">{activeResult.error}</p>
                ) : showRaw ? (
                  <pre
                    onPointerDown={(e) => e.stopPropagation()}
                    className="wb-selectable cursor-text whitespace-pre-wrap break-all font-mono text-[10px] text-zinc-300"
                  >
                    {JSON.stringify(activeResult.data ?? {}, null, 2)}
                  </pre>
                ) : activeRows.length === 0 ? (
                  <p className="text-zinc-500">Нет структурированных данных</p>
                ) : (
                  <dl className="space-y-1.5">
                    {activeRows.map(([k, v], i) => (
                      <div key={`${k}-${i}`} className="group/row flex items-start justify-between gap-2 border-b border-white/[0.04] pb-1 last:border-0">
                        <div className="min-w-0 flex-1">
                          <dt className="truncate font-mono text-[9.5px] text-zinc-500" title={k}>
                            {k}
                            {(() => {
                              const match = repeatedFields.find(
                                (entry) =>
                                  entry.field.toLowerCase() === k.toLowerCase() &&
                                  entry.value.trim().toLowerCase() === v.trim().toLowerCase(),
                              );
                              return match ? (
                                <span className="ml-1 text-[#98aee2]" title={`То же значение: ${match.providers.join(', ')}`}>
                                  · {match.providers.length} {pluralRu(match.providers.length, 'источник', 'источника', 'источников')}
                                </span>
                              ) : null;
                            })()}
                          </dt>
                          <dd className="mt-0.5 break-all font-mono text-[10.5px] text-zinc-200">
                            {(() => {
                              const safeVal = safeHttpUrl(v);
                              return safeVal ? (
                                <a
                                  href={safeVal}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  className="text-[#98aee2] underline decoration-[#6c8cd5]/50 hover:text-white"
                                >
                                  {v}
                                </a>
                              ) : (
                                v
                              );
                            })()}
                          </dd>
                        </div>
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => onCopy(v, k)}
                          title="Скопировать значение"
                          className="mt-0.5 shrink-0 rounded p-1 text-zinc-500 opacity-0 transition hover:bg-white/10 hover:text-white group-hover/row:opacity-100"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            ) : null}
          </div>
          <div className="flex items-center justify-between border-t border-white/[0.05] px-3 py-1.5 font-mono text-[9.5px] text-zinc-500">
            <span>
              {rc.summary.highlights.length} фактов · {rc.results.length} {pluralRu(rc.results.length, 'отчёт', 'отчёта', 'отчётов')}
            </span>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => onInspect(rc.entityId)}
              className="text-[#98aee2] transition hover:text-white"
            >
              Инспектор →
            </button>
          </div>
        </>
      )}
    </div>
  );
}
