'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  Copy,
  FileText,
  GitFork,
  Info,
  KeyRound,
  Loader2,
  Sparkles,
  StickyNote,
  X,
} from 'lucide-react';
import { api, type AiAnalysisResult } from '@/lib/api';
import { useAuth } from '@/components/providers';
import { Badge, Button, QueryError, Skeleton } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

function confidenceBadgeClass(confidence: string | number): string {
  const norm = String(confidence).toLowerCase();
  const num = Number(confidence);
  if ((!Number.isNaN(num) && num >= 0.75) || norm.includes('high') || norm.includes('высок')) {
    return 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300';
  }
  if ((!Number.isNaN(num) && num >= 0.45) || norm.includes('med') || norm.includes('сред')) {
    return 'border-amber-500/35 bg-amber-500/15 text-amber-300';
  }
  return 'border-zinc-500/35 bg-zinc-500/15 text-zinc-300';
}

export function AiAnalystModal({
  investigationId,
  investigationTitle,
  onAddNote,
  onBoardMutated,
  onClose,
}: {
  investigationId: string;
  investigationTitle: string;
  onAddNote: (title: string, body: string) => void;
  onBoardMutated?: () => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const isAdmin = session?.role === 'ADMIN';
  const [quickGeminiKey, setQuickGeminiKey] = useState('');
  const [provider, setProvider] = useState<'gemini' | 'ollama'>('gemini');

  const saveQuickKeyMut = useMutation({
    mutationFn: () => api.setAiConfig({ geminiApiKey: quickGeminiKey.trim() }),
    onSuccess: () => {
      setQuickGeminiKey('');
      queryClient.invalidateQueries({ queryKey: ['ai-status'] });
    },
  });
  const [language, setLanguage] = useState<'ru' | 'en'>('ru');
  const [customModel, setCustomModel] = useState('');
  const [agentPrompt, setAgentPrompt] = useState('');
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [result, setResult] = useState<AiAnalysisResult | null>(null);
  const [markdownOpen, setMarkdownOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [addedToBoard, setAddedToBoard] = useState(false);

  // Esc to close
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const statusQuery = useQuery({
    queryKey: ['ai-status'],
    queryFn: () => api.aiStatus(),
  });

  // Sync default provider once status loads
  useEffect(() => {
    if (!statusQuery.data) return;
    if (statusQuery.data.defaultProvider) {
      setProvider(statusQuery.data.defaultProvider);
    } else if (statusQuery.data.geminiConfigured) {
      setProvider('gemini');
    } else if (statusQuery.data.ollamaConfigured) {
      setProvider('ollama');
    }
  }, [statusQuery.data]);

  const analyzeMut = useMutation({
    mutationFn: () =>
      api.analyzeInvestigation(investigationId, {
        provider,
        language,
        model: customModel.trim() || undefined,
      }),
    onSuccess: (data) => {
      setResult(data);
      setAddedToBoard(false);
    },
  });

  const agentMut = useMutation({
    mutationFn: (prompt: string) =>
      api.runAiAgent(investigationId, {
        prompt,
        provider,
        language,
        model: customModel.trim() || undefined,
        maxIterations: 6,
        previousInteractionId: interactionId ?? undefined,
      }),
    onSuccess: (data) => {
      setResult(data);
      if (data.interactionId) setInteractionId(data.interactionId);
      setAddedToBoard(false);
      if (data.boardMutated) onBoardMutated?.();
    },
  });

  const status = statusQuery.data;
  const neitherConfigured =
    status !== undefined && !status.geminiConfigured && !status.ollamaConfigured;

  const selectedProviderConfigured = status
    ? provider === 'gemini'
      ? status.geminiConfigured
      : status.ollamaConfigured
    : true;

  const defaultModelPlaceholder = status
    ? provider === 'gemini'
      ? status.geminiModel
      : status.ollamaModel
    : 'Модель по умолчанию';

  async function handleCopyMarkdown() {
    if (!result?.reportMarkdown) return;
    try {
      await navigator.clipboard.writeText(result.reportMarkdown);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  }

  function handleAddBoardNote() {
    if (!result) return;
    const noteTitle = `AI-разбор: ${investigationTitle}`;
    const noteBody =
      result.reportMarkdown?.trim() ||
      [
        result.summary,
        result.hypotheses.length
          ? `\nГипотезы:\n${result.hypotheses.map((h) => `- ${h.title} (${h.confidence}): ${h.reasoning}`).join('\n')}`
          : '',
        result.nextSteps.length
          ? `\nСледующие шаги:\n${result.nextSteps.map((s) => `- ${s}`).join('\n')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

    onAddNote(noteTitle, noteBody);
    setAddedToBoard(true);
  }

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
        aria-label="AI-аналитик расследования"
        className="wb-card animate-scale-up flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121216] shadow-[0_24px_80px_-16px_rgba(0,0,0,0.85)]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#6c8cd5]/35 bg-[#6c8cd5]/15 text-[#98aee2]">
              <Bot className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-white">AI-аналитик 0xDash</h2>
                {status && (
                  <>
                    <Badge
                      value={status.geminiConfigured ? `Gemini: ${status.geminiModel}` : 'Gemini: off'}
                      className={
                        status.geminiConfigured
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                          : 'border-white/[0.06] bg-white/[0.03] text-zinc-500'
                      }
                    />
                    <Badge
                      value={status.ollamaConfigured ? `Ollama: ${status.ollamaModel}` : 'Ollama: off'}
                      className={
                        status.ollamaConfigured
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                          : 'border-white/[0.06] bg-white/[0.03] text-zinc-500'
                      }
                    />
                  </>
                )}
              </div>
              <p className="mt-0.5 truncate text-xs text-zinc-400">
                Доска: <span className="text-zinc-200">{investigationTitle}</span>
              </p>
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

        {/* Controls Bar */}
        <div className="flex flex-wrap items-end gap-3 border-b border-white/[0.08] bg-[#18181b]/60 px-5 py-3.5">
          <div>
            <span className="field-label mb-1.5 block">Провайдер LLM</span>
            <div className="liquid-glass-pill inline-flex rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setProvider('gemini')}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  provider === 'gemini'
                    ? 'bg-[#6c8cd5]/25 text-white'
                    : 'text-zinc-400 hover:text-zinc-200',
                )}
              >
                Gemini
              </button>
              <button
                type="button"
                onClick={() => setProvider('ollama')}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  provider === 'ollama'
                    ? 'bg-[#6c8cd5]/25 text-white'
                    : 'text-zinc-400 hover:text-zinc-200',
                )}
              >
                Ollama
              </button>
            </div>
          </div>

          <div>
            <span className="field-label mb-1.5 block">Язык отчёта</span>
            <div className="liquid-glass-pill inline-flex rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setLanguage('ru')}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  language === 'ru'
                    ? 'bg-[#6c8cd5]/25 text-white'
                    : 'text-zinc-400 hover:text-zinc-200',
                )}
              >
                Русский
              </button>
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                  language === 'en'
                    ? 'bg-[#6c8cd5]/25 text-white'
                    : 'text-zinc-400 hover:text-zinc-200',
                )}
              >
                English
              </button>
            </div>
          </div>

          <div className="min-w-[180px] flex-1">
            <label className="field-label mb-1.5 block">Модель (опционально)</label>
            <input
              type="text"
              value={customModel}
              onChange={(e) => setCustomModel(e.target.value)}
              placeholder={defaultModelPlaceholder}
              className="field py-1.5 font-mono text-xs"
            />
          </div>

          <Button
            variant="primary"
            loading={analyzeMut.isPending}
            disabled={statusQuery.isLoading || neitherConfigured || !selectedProviderConfigured || agentMut.isPending}
            onClick={() => analyzeMut.mutate()}
            className="shrink-0"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Быстрый разбор
          </Button>
        </div>

        {/* Autonomous Gemini Agent Prompt Bar (RAG + Function Calling + Live Graph Mutations) */}
        <div className="border-b border-white/[0.08] bg-[#141418] px-5 py-3 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-[#98aee2]">Автономный агент (RAG + граф):</span>
            {[
              'Найди скрытые связи, пробей ключевые индикаторы и нанеси на граф',
              'Проверь совпадения по всей БД (RAG) и добавь сводную заметку на доску',
              'Запусти обогащение для непроверенных узлов и оцени риски',
            ].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setAgentPrompt(preset)}
                className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 text-[10px] text-zinc-400 transition hover:border-[#6c8cd5]/40 hover:text-zinc-200"
              >
                {preset}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!agentPrompt.trim() || agentMut.isPending) return;
              agentMut.mutate(agentPrompt.trim());
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={agentPrompt}
              onChange={(e) => setAgentPrompt(e.target.value)}
              placeholder="Дайте задачу агенту: например, «Пробей домен, найди связанные IP по БД и добавь связи на граф»…"
              className="field flex-1 py-1.5 text-xs"
            />
            <Button
              type="submit"
              variant="primary"
              loading={agentMut.isPending}
              disabled={!agentPrompt.trim() || neitherConfigured || !selectedProviderConfigured || analyzeMut.isPending}
              className="shrink-0"
            >
              <Bot className="h-3.5 w-3.5" />
              Запустить агента
            </Button>
          </form>
        </div>

        {/* Body */}
        <div className="wb-scroll flex-1 overflow-y-auto p-5 space-y-5">
          {statusQuery.isLoading && <Skeleton className="h-24" />}
          {statusQuery.isError && <QueryError error={statusQuery.error} />}
          {agentMut.isError && <QueryError error={agentMut.error} />}

          {result?.actions && result.actions.length > 0 && (
            <section className="rounded-xl border border-[#6c8cd5]/25 bg-[#6c8cd5]/5 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#98aee2]">
                  Выполненные шаги агента ({result.actions.length})
                </h3>
                {result.boardMutated && (
                  <Badge value="Граф обновлён" className="border-emerald-500/35 bg-emerald-500/15 text-emerald-300" />
                )}
              </div>
              <div className="space-y-1.5">
                {result.actions.map((act, idx) => (
                  <div key={`${act.iteration}-${act.tool}-${idx}`} className="flex items-start gap-2 rounded-lg border border-white/[0.06] bg-[#121216]/80 px-3 py-1.5 text-xs">
                    <span className="font-mono text-[10px] text-zinc-500">#{act.iteration}</span>
                    <Badge value={act.tool} className={act.ok ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300' : 'border-rose-500/25 bg-rose-500/10 text-rose-300'} />
                    <span className="flex-1 text-zinc-300">{act.summary}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {neitherConfigured && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-100">
              <div className="flex items-start gap-2.5">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <div className="flex-1 space-y-2.5">
                  <p className="font-semibold text-amber-200">
                    AI-ассистент 0xDash сейчас недоступен — API-ключ проекта не задан
                  </p>
                  <p className="leading-5 text-amber-100/80">
                    Все OSINT-провайдеры, граф, карты и поиск работают без ограничений. Чтобы включить AI-помощника,{' '}
                    {isAdmin
                      ? 'вставьте Gemini API Key прямо здесь (или настройте Gemini / Ollama в разделе «Провайдеры»):'
                      : 'обратитесь к администратору для указания GEMINI_API_KEY или OLLAMA_URL в разделе «Провайдеры».'}
                  </p>
                  {isAdmin && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (quickGeminiKey.trim().length < 10 || saveQuickKeyMut.isPending) return;
                        saveQuickKeyMut.mutate();
                      }}
                      className="flex flex-wrap items-center gap-2 pt-1"
                    >
                      <input
                        type="password"
                        value={quickGeminiKey}
                        onChange={(e) => setQuickGeminiKey(e.target.value)}
                        placeholder="Вставьте GEMINI_API_KEY (AIzaSy…)"
                        className="field max-w-sm flex-1 py-1.5 font-mono text-xs"
                      />
                      <Button
                        type="submit"
                        variant="primary"
                        loading={saveQuickKeyMut.isPending}
                        disabled={quickGeminiKey.trim().length < 10}
                      >
                        <KeyRound className="h-3.5 w-3.5" /> Активировать AI
                      </Button>
                    </form>
                  )}
                  {saveQuickKeyMut.isError && <QueryError error={saveQuickKeyMut.error} />}
                </div>
              </div>
            </div>
          )}

          {!neitherConfigured && !selectedProviderConfigured && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
              Выбранный провайдер ({provider === 'gemini' ? 'Gemini' : 'Ollama'}) не настроен.
              Переключитесь на доступный провайдер или укажите{' '}
              <code className="rounded bg-black/30 px-1 py-0.5 font-mono">
                {provider === 'gemini' ? 'GEMINI_API_KEY' : 'OLLAMA_URL'}
              </code>{' '}
              в <code className="rounded bg-black/30 px-1 py-0.5 font-mono">.env</code>.
            </div>
          )}

          {analyzeMut.isError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
              <p className="font-semibold">Ошибка AI-анализа</p>
              <p className="mt-1 text-rose-200/80">{analyzeMut.error.message}</p>
            </div>
          )}

          {analyzeMut.isPending && (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-white/[0.08] bg-[#18181b]/70 py-14 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-[#6c8cd5]" />
              <div>
                <p className="text-sm font-medium text-white">
                  Анализируем сущности, связи и находки…
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  Это может занять от 5 до 30 секунд в зависимости от модели.
                </p>
              </div>
            </div>
          )}

          {!analyzeMut.isPending && !result && !neitherConfigured && (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.09] bg-[#18181b]/40 py-14 text-center">
              <Sparkles className="mb-3 h-7 w-7 text-[#6c8cd5]" />
              <p className="text-sm font-medium text-zinc-200">Готово к анализу расследования</p>
              <p className="mt-1 max-w-md text-xs leading-5 text-zinc-500">
                AI изучит граф сущностей, ответы OSINT-провайдеров и находки, сформулирует гипотезы
                связей, выявит противоречия и предложит следующие шаги.
              </p>
            </div>
          )}

          {result && !analyzeMut.isPending && (
            <div className="space-y-4">
              {/* Meta bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#18181b]/70 px-4 py-2.5 text-[11px] text-zinc-400">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    value={`${result.provider} · ${result.model}`}
                    className="border-[#6c8cd5]/35 bg-[#6c8cd5]/15 text-[#98aee2]"
                  />
                  <span className="font-mono">
                    {new Date(result.generatedAt).toLocaleString('ru')}
                  </span>
                </div>
                <Button
                  variant="secondary"
                  onClick={handleAddBoardNote}
                  className="px-3 py-1 text-xs"
                >
                  {addedToBoard ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      Добавлено на доску
                    </>
                  ) : (
                    <>
                      <StickyNote className="h-3.5 w-3.5 text-[#98aee2]" />
                      Добавить на доску как заметку
                    </>
                  )}
                </Button>
              </div>

              {/* Резюме */}
              <section className="rounded-xl border border-white/[0.08] bg-[#18181b] p-4">
                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#98aee2]">
                  <FileText className="h-3.5 w-3.5" />
                  Резюме
                </h3>
                <p className="mt-2.5 whitespace-pre-wrap text-sm leading-6 text-zinc-200">
                  {result.summary}
                </p>
              </section>

              {/* Гипотезы связей */}
              <section className="rounded-xl border border-white/[0.08] bg-[#18181b] p-4">
                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#98aee2]">
                  <GitFork className="h-3.5 w-3.5" />
                  Гипотезы связей ({result.hypotheses.length})
                </h3>
                {result.hypotheses.length === 0 ? (
                  <p className="mt-2 text-xs text-zinc-500">Гипотезы не сформированы.</p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {result.hypotheses.map((hyp, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-white/[0.07] bg-[#121216] p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-white">{hyp.title}</span>
                          <Badge
                            value={String(hyp.confidence)}
                            className={confidenceBadgeClass(hyp.confidence)}
                          />
                        </div>
                        <p className="mt-1.5 text-xs leading-5 text-zinc-400">{hyp.reasoning}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Противоречия и аномалии + Рекомендуемые следующие шаги */}
              <div className="grid gap-4 md:grid-cols-2">
                <section className="rounded-xl border border-white/[0.08] bg-[#18181b] p-4">
                  <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Противоречия и аномалии ({result.contradictions.length})
                  </h3>
                  {result.contradictions.length === 0 ? (
                    <p className="mt-2 text-xs text-zinc-500">
                      Явных противоречий не обнаружено.
                    </p>
                  ) : (
                    <ul className="mt-2.5 space-y-2 text-xs leading-5 text-zinc-300">
                      {result.contradictions.map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="rounded-xl border border-white/[0.08] bg-[#18181b] p-4">
                  <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                    <Compass className="h-3.5 w-3.5" />
                    Рекомендуемые следующие шаги ({result.nextSteps.length})
                  </h3>
                  {result.nextSteps.length === 0 ? (
                    <p className="mt-2 text-xs text-zinc-500">Нет дополнительных рекомендаций.</p>
                  ) : (
                    <ol className="mt-2.5 space-y-2 text-xs leading-5 text-zinc-300">
                      {result.nextSteps.map((step, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded bg-emerald-500/15 font-mono text-[10px] text-emerald-300">
                            {idx + 1}
                          </span>
                          <span>{step}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              </div>

              {/* Полный отчёт (Markdown) */}
              <section className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#18181b]">
                <div className="flex items-center justify-between px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setMarkdownOpen((v) => !v)}
                    className="flex items-center gap-2 text-xs font-semibold text-zinc-200 hover:text-white"
                  >
                    {markdownOpen ? (
                      <ChevronDown className="h-4 w-4 text-zinc-400" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-zinc-400" />
                    )}
                    <span>Полный отчёт (Markdown)</span>
                  </button>

                  <Button
                    variant="ghost"
                    onClick={handleCopyMarkdown}
                    className="px-2.5 py-1 text-[11px]"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Скопировано
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Копировать Markdown
                      </>
                    )}
                  </Button>
                </div>

                {markdownOpen && (
                  <pre className="wb-scroll max-h-80 overflow-auto border-t border-white/[0.08] bg-[#0e0e11] p-4 font-mono text-[11px] leading-5 text-zinc-300 whitespace-pre-wrap">
                    {result.reportMarkdown}
                  </pre>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
