'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  GitBranch,
  Layers,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Workflow,
  X,
} from 'lucide-react';
import {
  api,
  type GraphNode,
  type PlaybookRunResult,
  type PlaybookStep,
  type PlaybookTemplate,
} from '@/lib/api';
import { Badge, Button, QueryError, Skeleton } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

type PlaybookTab = 'presets' | 'builder';

export function PlaybookModal({
  investigationId,
  entity,
  availableProviders,
  onLaunched,
  onClose,
}: {
  investigationId: string;
  entity: GraphNode;
  availableProviders: Array<{ name: string; displayName: string; enabled: boolean }>;
  onLaunched: (result: PlaybookRunResult) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<PlaybookTab>('presets');
  const [selectedPlaybookId, setSelectedPlaybookId] = useState<string | null>(null);
  const [forceRefresh, setForceRefresh] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [customSteps, setCustomSteps] = useState<PlaybookStep[]>(() => [
    {
      label: 'Шаг 1: Базовое обогащение',
      providers: availableProviders
        .filter((p) => p.enabled)
        .slice(0, 3)
        .map((p) => p.name),
      depth: 0,
    },
  ]);

  // Esc to close (capture + stopPropagation so underlying drawer stays open)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const playbooksQuery = useQuery({
    queryKey: ['playbooks'],
    queryFn: () => api.playbooks(),
  });

  const sortedPlaybooks = useMemo(() => {
    const list = playbooksQuery.data ?? [];
    return [...list].sort((a, b) => {
      const aMatch = a.targetKinds.includes(entity.kind) ? 1 : 0;
      const bMatch = b.targetKinds.includes(entity.kind) ? 1 : 0;
      return bMatch - aMatch;
    });
  }, [playbooksQuery.data, entity.kind]);

  // Auto-select first matching playbook when loaded
  useEffect(() => {
    if (selectedPlaybookId || sortedPlaybooks.length === 0) return;
    const firstMatch = sortedPlaybooks.find((p) => p.targetKinds.includes(entity.kind));
    setSelectedPlaybookId((firstMatch ?? sortedPlaybooks[0]).id);
  }, [sortedPlaybooks, selectedPlaybookId, entity.kind]);

  const runPlaybookMut = useMutation({
    mutationFn: (body: {
      entityId: string;
      playbookId?: string;
      customSteps?: PlaybookStep[];
      forceRefresh?: boolean;
    }) => api.runPlaybook(investigationId, body),
    onSuccess: (result) => {
      onLaunched(result);
    },
  });

  function addCustomStep() {
    setCustomSteps((prev) => [
      ...prev,
      {
        label: `Шаг ${prev.length + 1}: Углубление`,
        providers: [],
        depth: prev.length === 0 ? 0 : 1,
      },
    ]);
  }

  function removeCustomStep(index: number) {
    setCustomSteps((prev) => prev.filter((_, i) => i !== index));
  }

  function updateStepLabel(index: number, label: string) {
    setCustomSteps((prev) =>
      prev.map((step, i) => (i === index ? { ...step, label } : step)),
    );
  }

  function updateStepDepth(index: number, depth: 0 | 1) {
    setCustomSteps((prev) =>
      prev.map((step, i) => (i === index ? { ...step, depth } : step)),
    );
  }

  function toggleStepProvider(index: number, providerName: string) {
    setCustomSteps((prev) =>
      prev.map((step, i) => {
        if (i !== index) return step;
        const exists = step.providers.includes(providerName);
        return {
          ...step,
          providers: exists
            ? step.providers.filter((p) => p !== providerName)
            : [...step.providers, providerName],
        };
      }),
    );
  }

  function selectEnabledProviders(index: number) {
    const enabledNames = availableProviders.filter((p) => p.enabled).map((p) => p.name);
    setCustomSteps((prev) =>
      prev.map((step, i) => (i === index ? { ...step, providers: enabledNames } : step)),
    );
  }

  function clearStepProviders(index: number) {
    setCustomSteps((prev) =>
      prev.map((step, i) => (i === index ? { ...step, providers: [] } : step)),
    );
  }

  function handleLaunch() {
    setValidationError(null);
    if (tab === 'presets') {
      if (!selectedPlaybookId) {
        setValidationError('Выберите плейбук для запуска.');
        return;
      }
      runPlaybookMut.mutate({
        entityId: entity.id,
        playbookId: selectedPlaybookId,
        forceRefresh,
      });
      return;
    }

    const validSteps = customSteps
      .map((s, idx) => ({
        label: s.label.trim() || `Шаг ${idx + 1}`,
        providers: s.providers,
        depth: s.depth ?? 0,
      }))
      .filter((s) => s.providers.length > 0);

    if (validSteps.length === 0) {
      setValidationError('Выберите хотя бы одного провайдера хотя бы на одном шаге цепочки.');
      return;
    }

    runPlaybookMut.mutate({
      entityId: entity.id,
      customSteps: validSteps,
      forceRefresh,
    });
  }

  const providerDisplayMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of availableProviders) map.set(p.name, p.displayName);
    return map;
  }, [availableProviders]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm animate-fade-in"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Запуск OSINT-плейбука"
        className="wb-card animate-scale-up flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121216] shadow-[0_24px_80px_-16px_rgba(0,0,0,0.85)]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#6c8cd5]/35 bg-[#6c8cd5]/15 text-[#98aee2]">
                <Workflow className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-white">OSINT-плейбуки и цепочки</h2>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-zinc-400">
                  <span>Целевая сущность:</span>
                  <Badge
                    value={entity.kind}
                    className="border-[#6c8cd5]/35 bg-[#6c8cd5]/15 text-[#98aee2]"
                  />
                  <span className="truncate font-mono text-zinc-200">{entity.label}</span>
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.06] hover:text-white"
            aria-label="Закрыть"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] bg-[#18181b]/50 px-5 py-2.5">
          <div className="liquid-glass-pill inline-flex rounded-xl p-1">
            <button
              type="button"
              onClick={() => {
                setTab('presets');
                setValidationError(null);
              }}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                tab === 'presets'
                  ? 'border border-[#6c8cd5]/40 bg-[#6c8cd5]/20 text-white'
                  : 'border border-transparent text-zinc-400 hover:text-zinc-100',
              )}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Готовые плейбуки
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('builder');
                setValidationError(null);
              }}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
                tab === 'builder'
                  ? 'border border-[#6c8cd5]/40 bg-[#6c8cd5]/20 text-white'
                  : 'border border-transparent text-zinc-400 hover:text-zinc-100',
              )}
            >
              <GitBranch className="h-3.5 w-3.5" />
              Конструктор цепочки
            </button>
          </div>

          <span className="font-mono text-[11px] text-zinc-500">
            Активных провайдеров: {availableProviders.filter((p) => p.enabled).length}
          </span>
        </div>

        {/* Content */}
        <div className="wb-scroll flex-1 overflow-y-auto p-5">
          {tab === 'presets' && (
            <div className="space-y-3">
              {playbooksQuery.isLoading && (
                <div className="space-y-3">
                  {[1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-28" />
                  ))}
                </div>
              )}

              {playbooksQuery.isError && <QueryError error={playbooksQuery.error} />}

              {!playbooksQuery.isLoading &&
                !playbooksQuery.isError &&
                sortedPlaybooks.length === 0 && (
                  <div className="rounded-xl border border-white/[0.08] bg-[#18181b] p-6 text-center text-xs text-zinc-400">
                    Готовые плейбуки не найдены. Воспользуйтесь вкладкой «Конструктор цепочки».
                  </div>
                )}

              {sortedPlaybooks.map((playbook: PlaybookTemplate) => {
                const matchesKind = playbook.targetKinds.includes(entity.kind);
                const selected = selectedPlaybookId === playbook.id;

                return (
                  <button
                    key={playbook.id}
                    type="button"
                    onClick={() => setSelectedPlaybookId(playbook.id)}
                    className={cn(
                      'w-full rounded-xl border p-4 text-left transition-all',
                      selected
                        ? 'border-[#6c8cd5] bg-[#6c8cd5]/10 shadow-[0_0_0_1px_rgba(108,140,213,0.25)]'
                        : matchesKind
                          ? 'border-white/[0.12] bg-[#18181b] hover:border-[#6c8cd5]/50'
                          : 'border-white/[0.06] bg-[#18181b]/55 opacity-75 hover:opacity-100 hover:border-white/[0.14]',
                    )}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-white">{playbook.name}</span>
                          {matchesKind && (
                            <Badge
                              value={`Подходит для ${entity.kind}`}
                              className="border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                            />
                          )}
                        </div>
                        <p className="mt-1 text-xs leading-5 text-zinc-400">
                          {playbook.description}
                        </p>
                      </div>

                      <div
                        className={cn(
                          'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                          selected
                            ? 'border-[#6c8cd5] bg-[#6c8cd5] text-white'
                            : 'border-white/20 bg-transparent',
                        )}
                      >
                        {selected && <Check className="h-3 w-3" />}
                      </div>
                    </div>

                    {/* Multi-step chain preview */}
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {playbook.steps.map((step, idx) => (
                        <React.Fragment key={`${playbook.id}-step-${idx}`}>
                          <div className="rounded-lg border border-white/[0.08] bg-[#121216] px-2.5 py-2">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[10px] text-[#98aee2]">
                                #{idx + 1}
                              </span>
                              <span className="text-[11px] font-medium text-zinc-200">
                                {step.label}
                              </span>
                              <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9px] text-zinc-400">
                                depth {step.depth ?? 0}
                              </span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {step.providers.map((p) => (
                                <span
                                  key={p}
                                  className="rounded border border-white/[0.07] bg-[#1c1c20] px-1.5 py-0.5 font-mono text-[10px] text-zinc-300"
                                >
                                  {providerDisplayMap.get(p) ?? p}
                                </span>
                              ))}
                            </div>
                          </div>
                          {idx < playbook.steps.length - 1 && (
                            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-600" />
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {tab === 'builder' && (
            <div className="space-y-4">
              {customSteps.map((step, index) => (
                <div
                  key={index}
                  className="rounded-xl border border-white/[0.08] bg-[#18181b] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-1 items-center gap-2 min-w-[200px]">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[#6c8cd5]/35 bg-[#6c8cd5]/15 font-mono text-[11px] font-semibold text-[#98aee2]">
                        {index + 1}
                      </span>
                      <input
                        type="text"
                        value={step.label}
                        onChange={(e) => updateStepLabel(index, e.target.value)}
                        placeholder={`Название шага ${index + 1}`}
                        className="field py-1.5 text-xs"
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#121216] p-0.5">
                        <button
                          type="button"
                          onClick={() => updateStepDepth(index, 0)}
                          className={cn(
                            'rounded-md px-2.5 py-1 font-mono text-[10px] transition',
                            (step.depth ?? 0) === 0
                              ? 'bg-[#6c8cd5]/25 text-white'
                              : 'text-zinc-400 hover:text-zinc-200',
                          )}
                          title="Обогатить только выбранную сущность"
                        >
                          Depth 0
                        </button>
                        <button
                          type="button"
                          onClick={() => updateStepDepth(index, 1)}
                          className={cn(
                            'rounded-md px-2.5 py-1 font-mono text-[10px] transition',
                            step.depth === 1
                              ? 'bg-[#6c8cd5]/25 text-white'
                              : 'text-zinc-400 hover:text-zinc-200',
                          )}
                          title="Обогатить также связанные сущности (глубина 1)"
                        >
                          Depth 1
                        </button>
                      </div>

                      {customSteps.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeCustomStep(index)}
                          className="rounded-lg border border-rose-500/20 bg-rose-500/10 p-1.5 text-rose-300 transition hover:bg-rose-500/20"
                          title="Удалить шаг"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <span className="field-label flex items-center gap-1.5">
                        <Layers className="h-3 w-3" />
                        Провайдеры шага ({step.providers.length})
                      </span>
                      <div className="flex items-center gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() => selectEnabledProviders(index)}
                          className="text-[#98aee2] hover:text-white transition"
                        >
                          Выбрать активные
                        </button>
                        <span className="text-zinc-600">·</span>
                        <button
                          type="button"
                          onClick={() => clearStepProviders(index)}
                          className="text-zinc-400 hover:text-zinc-200 transition"
                        >
                          Очистить
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {availableProviders.map((provider) => {
                        const active = step.providers.includes(provider.name);
                        return (
                          <button
                            key={provider.name}
                            type="button"
                            onClick={() => toggleStepProvider(index, provider.name)}
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors',
                              active
                                ? 'border-[#6c8cd5] bg-[#6c8cd5]/20 text-white'
                                : provider.enabled
                                  ? 'border-white/[0.09] bg-[#121216] text-zinc-300 hover:border-white/25 hover:text-white'
                                  : 'border-white/[0.05] bg-[#121216]/60 text-zinc-500 hover:border-white/15',
                            )}
                          >
                            <span
                              className={cn(
                                'h-1.5 w-1.5 rounded-full',
                                provider.enabled ? 'bg-emerald-400' : 'bg-zinc-600',
                              )}
                            />
                            <span>{provider.displayName}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ))}

              <Button variant="secondary" onClick={addCustomStep} className="w-full border-dashed">
                <Plus className="h-4 w-4" />
                Добавить шаг в цепочку
              </Button>
            </div>
          )}

          {(validationError || runPlaybookMut.isError) && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{validationError ?? runPlaybookMut.error?.message}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-col gap-3 border-t border-white/[0.08] bg-[#18181b]/70 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-300 select-none">
            <input
              type="checkbox"
              checked={forceRefresh}
              onChange={(e) => setForceRefresh(e.target.checked)}
              className="h-4 w-4 rounded border-white/20 bg-[#121216] accent-[#6c8cd5]"
            />
            <RefreshCw className="h-3.5 w-3.5 text-zinc-400" />
            <span>Обновить данные (без кэша)</span>
          </label>

          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Отмена
            </Button>
            <Button
              variant="primary"
              loading={runPlaybookMut.isPending}
              onClick={handleLaunch}
            >
              <Play className="h-3.5 w-3.5" />
              Запустить плейбук
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
