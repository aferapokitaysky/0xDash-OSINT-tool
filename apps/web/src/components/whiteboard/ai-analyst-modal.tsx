'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bot,
  Boxes,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  KeyRound,
  Loader2,
  Paperclip,
  Send,
  Settings2,
  Sparkles,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import {
  api,
  type AiAnalysisResult,
  type BoardCluster,
  type GraphNode,
} from '@/lib/api';
import { useAuth } from '@/components/providers';
import { Badge, Button, QueryError } from '@/components/ui/primitives';
import { CryptoLogo, resolveNodeCryptoNetworks } from './crypto-badge';
import { cn } from '@/lib/utils';

export type PinnedChatItem =
  | { kind: 'entity'; id: string; label: string; entityKind: GraphNode['kind'] }
  | { kind: 'cluster'; id: string; name: string; color: string; cardIds: string[] };

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  pinned?: PinnedChatItem[];
  result?: AiAnalysisResult;
  createdAt: string;
  error?: string;
}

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
  nodes,
  clusters,
  selectedIds,
  pinnedItems,
  onPinItems,
  onUnpinItem,
  onClearPins,
  onAddNote,
  onBoardMutated,
  onClose,
}: {
  investigationId: string;
  investigationTitle: string;
  nodes: GraphNode[];
  clusters: BoardCluster[];
  selectedIds: string[];
  pinnedItems: PinnedChatItem[];
  onPinItems: (items: PinnedChatItem[]) => void;
  onUnpinItem: (kind: PinnedChatItem['kind'], id: string) => void;
  onClearPins: () => void;
  onAddNote: (title: string, body: string) => void;
  onBoardMutated?: () => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const isAdmin = session?.role === 'ADMIN';

  const [provider, setProvider] = useState<'gemini' | 'ollama'>('gemini');
  const [language, setLanguage] = useState<'ru' | 'en'>('ru');
  const [customModel, setCustomModel] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [quickGeminiKey, setQuickGeminiKey] = useState('');
  const [draft, setDraft] = useState('');
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [expandedReportId, setExpandedReportId] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [notedMsgId, setNotedMsgId] = useState<string | null>(null);

  const feedRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const statusQuery = useQuery({
    queryKey: ['ai-status'],
    queryFn: () => api.aiStatus(),
  });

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

  useEffect(() => {
    feedRef.current?.scrollTo({ top: feedRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  const status = statusQuery.data;
  const neitherConfigured =
    status !== undefined && !status.geminiConfigured && !status.ollamaConfigured;
  const selectedProviderConfigured = status
    ? provider === 'gemini'
      ? status.geminiConfigured
      : status.ollamaConfigured
    : false;

  const saveQuickKeyMut = useMutation({
    mutationFn: () => api.setAiConfig({ geminiApiKey: quickGeminiKey.trim() }),
    onSuccess: () => {
      setQuickGeminiKey('');
      queryClient.invalidateQueries({ queryKey: ['ai-status'] });
    },
  });

  const selectedBoardNodes = useMemo(() => {
    const sel = new Set(selectedIds);
    return nodes.filter((n) => sel.has(n.id));
  }, [nodes, selectedIds]);

  const unpinnedSelectedNodes = useMemo(() => {
    const pinnedSet = new Set(pinnedItems.filter((p) => p.kind === 'entity').map((p) => p.id));
    return selectedBoardNodes.filter((n) => !pinnedSet.has(n.id));
  }, [selectedBoardNodes, pinnedItems]);

  function buildPromptWithContext(userText: string, pins: PinnedChatItem[]): string {
    if (pins.length === 0) return userText;
    const nodeById = new Map(nodes.map((n) => [n.id, n]));
    const ctxLines: string[] = [];
    for (const pin of pins) {
      if (pin.kind === 'entity') {
        const node = nodeById.get(pin.id);
        const risk = node?.riskScore ? `, risk=${node.riskScore}` : '';
        ctxLines.push(`- Entity [${pin.entityKind}] "${pin.label}" (id=${pin.id}${risk})`);
      } else {
        const memberLabels = pin.cardIds
          .map((cid) => {
            const n = nodeById.get(cid);
            return n ? `${n.kind}:${n.label} (id=${n.id})` : cid;
          })
          .slice(0, 20);
        ctxLines.push(
          `- Cluster "${pin.name}" (id=${pin.id}, ${pin.cardIds.length} cards): ${memberLabels.join(', ')}`,
        );
      }
    }
    return `Фокус на закреплённых объектах доски:\n${ctxLines.join('\n')}\n\nЗапрос пользователя:\n${userText}`;
  }

  const sendMut = useMutation({
    mutationFn: async ({
      userText,
      pins,
      mode,
    }: {
      userText: string;
      pins: PinnedChatItem[];
      mode: 'agent' | 'analyze';
    }) => {
      if (mode === 'analyze') {
        return api.analyzeInvestigation(investigationId, {
          provider,
          language,
          model: customModel.trim() || undefined,
        });
      }
      const composed = buildPromptWithContext(userText, pins);
      return api.runAiAgent(investigationId, {
        prompt: composed,
        provider,
        language,
        model: customModel.trim() || undefined,
        maxIterations: 6,
        previousInteractionId: interactionId ?? undefined,
      });
    },
    onSuccess: (data) => {
      if (data.interactionId) setInteractionId(data.interactionId);
      setMessages((prev) => [
        ...prev,
        {
          id: `ai-${Date.now()}`,
          role: 'assistant',
          text: data.summary,
          result: data,
          createdAt: data.generatedAt || new Date().toISOString(),
        },
      ]);
      if (data.boardMutated) onBoardMutated?.();
    },
    onError: (err) => {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: '',
          error: err instanceof Error ? err.message : 'Не удалось выполнить запрос к AI-ассистенту',
          createdAt: new Date().toISOString(),
        },
      ]);
    },
  });

  function submitMessage(textOverride?: string, mode: 'agent' | 'analyze' = 'agent') {
    const clean = (textOverride ?? draft).trim();
    if (!clean || sendMut.isPending || neitherConfigured || !selectedProviderConfigured) return;
    const currentPins = [...pinnedItems];
    setMessages((prev) => [
      ...prev,
      {
        id: `usr-${Date.now()}`,
        role: 'user',
        text: clean,
        pinned: currentPins,
        createdAt: new Date().toISOString(),
      },
    ]);
    if (!textOverride) setDraft('');
    setPickerOpen(false);
    sendMut.mutate({ userText: clean, pins: currentPins, mode });
  }

  function pinSelectedFromBoard() {
    if (unpinnedSelectedNodes.length === 0) return;
    onPinItems(
      unpinnedSelectedNodes.map((n) => ({
        kind: 'entity',
        id: n.id,
        label: n.label,
        entityKind: n.kind,
      })),
    );
  }

  async function copyMarkdown(msgId: string, md: string) {
    try {
      await navigator.clipboard.writeText(md);
      setCopiedMsgId(msgId);
      window.setTimeout(() => setCopiedMsgId(null), 1600);
    } catch {
      // ignore
    }
  }

  function addReplyAsNote(msgId: string, result: AiAnalysisResult) {
    const title = `AI-сводка: ${investigationTitle}`;
    const body = result.reportMarkdown?.trim() || result.summary;
    onAddNote(title, body);
    setNotedMsgId(msgId);
  }

  return (
    <aside
      aria-label="AI-ассистент 0xDash"
      onPointerDown={(e) => e.stopPropagation()}
      className="wb-card animate-fade-up fixed bottom-20 right-[76px] top-16 z-40 flex w-[410px] max-w-[calc(100vw-6rem)] flex-col overflow-hidden rounded-2xl border border-white/[0.09] bg-[#121216]/95 shadow-[0_24px_80px_-16px_rgba(0,0,0,0.85)] backdrop-blur-xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#6c8cd5]/35 bg-[#6c8cd5]/15 text-[#98aee2]">
            <Bot className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="truncate text-sm font-semibold text-white">AI-ассистент</h2>
              {status && !neitherConfigured && (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" title="Активен" />
              )}
            </div>
            <p className="truncate text-[10.5px] text-zinc-500">
              {status && !neitherConfigured
                ? `${provider === 'gemini' ? 'Gemini' : 'Ollama'} · ${customModel.trim() || (provider === 'gemini' ? status.geminiModel : status.ollamaModel)}`
                : 'Ожидает настройки ключа'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setInteractionId(null);
              }}
              title="Очистить историю чата"
              className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-white/[0.06] hover:text-zinc-200"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            title="Настройки модели и языка"
            className={cn(
              'rounded-lg p-1.5 transition',
              settingsOpen ? 'bg-[#6c8cd5]/20 text-white' : 'text-zinc-400 hover:bg-white/[0.06] hover:text-white',
            )}
          >
            <Settings2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Свернуть чат"
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.06] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Collapsible compact settings bar */}
      {settingsOpen && (
        <div className="border-b border-white/[0.08] bg-[#16161b] px-4 py-3 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-zinc-400">Провайдер</span>
            <div className="liquid-glass-pill inline-flex rounded-lg p-0.5">
              {(['gemini', 'ollama'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setProvider(p)}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-[11px] font-medium capitalize transition',
                    provider === p ? 'bg-[#6c8cd5]/25 text-white' : 'text-zinc-400 hover:text-zinc-200',
                  )}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-zinc-400">Язык ответов</span>
            <div className="liquid-glass-pill inline-flex rounded-lg p-0.5">
              {([['ru', 'Русский'], ['en', 'English']] as const).map(([code, lbl]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLanguage(code)}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-[11px] font-medium transition',
                    language === code ? 'bg-[#6c8cd5]/25 text-white' : 'text-zinc-400 hover:text-zinc-200',
                  )}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
          <div>
            <input
              type="text"
              value={customModel}
              onChange={(e) => setCustomModel(e.target.value)}
              placeholder={`Модель (${provider === 'gemini' ? status?.geminiModel || 'gemini-helium' : status?.ollamaModel || 'llama3.1'})`}
              className="field py-1.5 font-mono text-[11px]"
            />
          </div>
        </div>
      )}

      {/* Main Content Area: Activation Gate OR Chat Feed */}
      {neitherConfigured ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#6c8cd5]/30 bg-[#6c8cd5]/10 text-[#98aee2]">
            <KeyRound className="h-5 w-5" />
          </div>
          <h3 className="mt-4 text-sm font-semibold text-white">AI-ассистент не активирован</h3>
          <p className="mt-1.5 max-w-xs text-xs leading-5 text-zinc-400">
            {isAdmin
              ? 'Вставьте API-ключ Gemini ниже — чат сразу станет доступен на всех досках без перезапуска.'
              : 'Попросите администратора добавить API-ключ Gemini или Ollama в разделе «Провайдеры».'}
          </p>

          {isAdmin && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (quickGeminiKey.trim().length < 10 || saveQuickKeyMut.isPending) return;
                saveQuickKeyMut.mutate();
              }}
              className="mt-5 w-full space-y-2.5"
            >
              <input
                type="password"
                value={quickGeminiKey}
                onChange={(e) => setQuickGeminiKey(e.target.value)}
                placeholder="Вставьте Gemini API Key (AIzaSy…)"
                className="field w-full py-2 font-mono text-xs"
              />
              <Button
                type="submit"
                variant="primary"
                loading={saveQuickKeyMut.isPending}
                disabled={quickGeminiKey.trim().length < 10}
                className="w-full justify-center"
              >
                <Sparkles className="h-3.5 w-3.5" /> Подключить и открыть чат
              </Button>
              {saveQuickKeyMut.isError && <QueryError error={saveQuickKeyMut.error} />}
            </form>
          )}
        </div>
      ) : (
        <>
          {/* Chat Messages Feed */}
          <div ref={feedRef} className="wb-scroll flex-1 space-y-3.5 overflow-y-auto px-4 py-4">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col justify-center space-y-4 py-6">
                <div className="text-center">
                  <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl border border-[#6c8cd5]/30 bg-[#6c8cd5]/10 text-[#98aee2]">
                    <Bot className="h-5 w-5" />
                  </div>
                  <p className="mt-3 text-xs font-medium text-zinc-200">
                    Закрепите карточку или кластер и задайте вопрос
                  </p>
                  <p className="mt-1 text-[11px] leading-4 text-zinc-500">
                    Ассистент умеет проверять индикаторы, искать скрытые связи и наносить результаты прямо на доску.
                  </p>
                </div>

                <div className="space-y-1.5">
                  {[
                    {
                      label: 'Сделать полный разбор текущей доски',
                      mode: 'analyze' as const,
                    },
                    {
                      label: 'Найди скрытые связи и нанеси их на граф',
                      mode: 'agent' as const,
                    },
                    {
                      label: 'Проверь неизученные узлы и добавь сводку на доску',
                      mode: 'agent' as const,
                    },
                  ].map((q) => (
                    <button
                      key={q.label}
                      type="button"
                      disabled={sendMut.isPending}
                      onClick={() => submitMessage(q.label, q.mode)}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2 text-left text-xs text-zinc-300 transition hover:border-[#6c8cd5]/40 hover:bg-[#6c8cd5]/10 hover:text-white"
                    >
                      <span>{q.label}</span>
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#98aee2]" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={cn(
                    'flex flex-col gap-1.5',
                    msg.role === 'user' ? 'items-end' : 'items-start',
                  )}
                >
                  {msg.role === 'user' ? (
                    <div className="max-w-[88%] space-y-1.5 rounded-2xl rounded-tr-sm border border-[#6c8cd5]/30 bg-[#6c8cd5]/15 px-3.5 py-2.5 text-xs text-zinc-100">
                      {msg.pinned && msg.pinned.length > 0 && (
                        <div className="flex flex-wrap gap-1 border-b border-white/10 pb-1.5">
                          {msg.pinned.map((p) => (
                            <span
                              key={`${p.kind}-${p.id}`}
                              className="inline-flex items-center gap-1 rounded-md bg-black/25 px-1.5 py-0.5 font-mono text-[10px] text-[#bacaee]"
                            >
                              {p.kind === 'cluster' ? (
                                <>
                                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: p.color }} />
                                  {p.name} ({p.cardIds.length})
                                </>
                              ) : (
                                <>
                                  <span className="text-zinc-400">{p.entityKind}:</span>
                                  <span className="max-w-[140px] truncate">{p.label}</span>
                                </>
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                      <p className="whitespace-pre-wrap break-words leading-5">{msg.text}</p>
                    </div>
                  ) : (
                    <div className="w-full space-y-2.5 rounded-2xl rounded-tl-sm border border-white/[0.08] bg-[#18181d] p-3.5 text-xs text-zinc-200">
                      {msg.error ? (
                        <div className="flex items-start gap-2 text-rose-300">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{msg.error}</span>
                        </div>
                      ) : (
                        <>
                          {msg.result?.actions && msg.result.actions.length > 0 && (
                            <div className="space-y-1 rounded-xl border border-white/[0.06] bg-[#121216] p-2">
                              <div className="flex items-center justify-between text-[10px] text-zinc-400">
                                <span>Выполнено действий: {msg.result.actions.length}</span>
                                {msg.result.boardMutated && (
                                  <span className="text-emerald-400">Доска обновлена</span>
                                )}
                              </div>
                              {msg.result.actions.map((act, idx) => (
                                <div key={idx} className="flex items-center gap-1.5 text-[10.5px] text-zinc-300">
                                  <span className={act.ok ? 'text-emerald-400' : 'text-rose-400'}>●</span>
                                  <span className="truncate">{act.summary}</span>
                                </div>
                              ))}
                            </div>
                          )}

                          <p className="whitespace-pre-wrap break-words leading-5 text-zinc-100">
                            {msg.text}
                          </p>

                          {msg.result && msg.result.hypotheses.length > 0 && (
                            <div className="space-y-1.5 pt-1">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                                Гипотезы
                              </span>
                              {msg.result.hypotheses.map((h, idx) => (
                                <div
                                  key={idx}
                                  className="rounded-lg border border-white/[0.06] bg-[#121216]/80 p-2 space-y-1"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-medium text-white">{h.title}</span>
                                    <Badge
                                      value={String(h.confidence)}
                                      className={confidenceBadgeClass(h.confidence)}
                                    />
                                  </div>
                                  <p className="text-[11px] leading-4 text-zinc-400">{h.reasoning}</p>
                                </div>
                              ))}
                            </div>
                          )}

                          {msg.result && msg.result.nextSteps.length > 0 && (
                            <div className="space-y-1 pt-1">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                                Следующие шаги
                              </span>
                              <ul className="space-y-1 text-[11px] text-zinc-300">
                                {msg.result.nextSteps.map((s, idx) => (
                                  <li key={idx} className="flex items-start gap-1.5">
                                    <span className="text-[#98aee2]">→</span>
                                    <span>{s}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {msg.result && (
                            <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2">
                              <button
                                type="button"
                                onClick={() => addReplyAsNote(msg.id, msg.result!)}
                                className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2 py-1 text-[10.5px] text-zinc-300 transition hover:bg-white/[0.08] hover:text-white"
                              >
                                {notedMsgId === msg.id ? (
                                  <Check className="h-3 w-3 text-emerald-400" />
                                ) : (
                                  <StickyNote className="h-3 w-3 text-[#98aee2]" />
                                )}
                                {notedMsgId === msg.id ? 'Добавлено' : 'На доску'}
                              </button>
                              {msg.result.reportMarkdown && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => copyMarkdown(msg.id, msg.result!.reportMarkdown)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2 py-1 text-[10.5px] text-zinc-300 transition hover:bg-white/[0.08] hover:text-white"
                                  >
                                    {copiedMsgId === msg.id ? (
                                      <Check className="h-3 w-3 text-emerald-400" />
                                    ) : (
                                      <Copy className="h-3 w-3 text-zinc-400" />
                                    )}
                                    {copiedMsgId === msg.id ? 'Скопировано' : 'Копировать'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedReportId((cur) => (cur === msg.id ? null : msg.id))
                                    }
                                    className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2 py-1 text-[10.5px] text-zinc-300 transition hover:bg-white/[0.08] hover:text-white"
                                  >
                                    {expandedReportId === msg.id ? (
                                      <ChevronDown className="h-3 w-3" />
                                    ) : (
                                      <ChevronRight className="h-3 w-3" />
                                    )}
                                    Отчёт
                                  </button>
                                </>
                              )}
                            </div>
                          )}

                          {expandedReportId === msg.id && msg.result?.reportMarkdown && (
                            <pre className="wb-scroll max-h-56 overflow-auto whitespace-pre-wrap rounded-xl border border-white/[0.06] bg-[#101014] p-2.5 font-mono text-[10.5px] leading-5 text-zinc-300">
                              {msg.result.reportMarkdown}
                            </pre>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}

            {sendMut.isPending && (
              <div className="flex items-center gap-2 rounded-2xl rounded-tl-sm border border-white/[0.07] bg-[#18181d] px-3.5 py-2.5 text-xs text-zinc-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6c8cd5]" />
                <span>Ассистент анализирует доску и выполняет проверки…</span>
              </div>
            )}
          </div>

          {/* Context Picker Popover (Clusters & Entities) */}
          {pickerOpen && (
            <div className="mx-3 mb-2 rounded-xl border border-white/[0.1] bg-[#16161b] p-2.5 shadow-2xl">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-zinc-200">
                  Закрепить в чате
                </span>
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  className="text-zinc-500 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="wb-scroll max-h-48 space-y-2 overflow-y-auto">
                {clusters.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[9.5px] font-semibold uppercase tracking-wider text-zinc-500">
                      Кластеры ({clusters.length})
                    </div>
                    {clusters.map((cl) => (
                      <button
                        key={cl.id}
                        type="button"
                        onClick={() => {
                          onPinItems([
                            {
                              kind: 'cluster',
                              id: cl.id,
                              name: cl.name,
                              color: cl.color,
                              cardIds: cl.cardIds,
                            },
                          ]);
                          setPickerOpen(false);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs text-zinc-200 transition hover:bg-white/[0.06]"
                      >
                        <span className="flex items-center gap-2 truncate">
                          <Boxes className="h-3.5 w-3.5 shrink-0" style={{ color: cl.color }} />
                          <span className="truncate">{cl.name}</span>
                        </span>
                        <span className="font-mono text-[10px] text-zinc-500">
                          {cl.cardIds.length} шт.
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-1">
                  <div className="text-[9.5px] font-semibold uppercase tracking-wider text-zinc-500">
                    Карточки доски ({nodes.length})
                  </div>
                  {nodes.length === 0 ? (
                    <p className="px-2 py-1 text-[11px] text-zinc-500">На доске пока нет карточек</p>
                  ) : (
                    nodes.map((n) => {
                      const cryptoNet =
                        n.kind === 'CRYPTO_WALLET' || /\.eth$/i.test(n.label)
                          ? resolveNodeCryptoNetworks(n.label, n.results).primary
                          : null;
                      return (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            onPinItems([
                              { kind: 'entity', id: n.id, label: n.label, entityKind: n.kind },
                            ]);
                            setPickerOpen(false);
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-zinc-200 transition hover:bg-white/[0.06]"
                        >
                          <span className="flex min-w-0 items-center gap-1.5">
                            {cryptoNet && <CryptoLogo network={cryptoNet.id} size={13} />}
                            <span className="truncate font-mono text-[11px]">{n.label}</span>
                          </span>
                          <span className="shrink-0 font-mono text-[9.5px] text-zinc-500">
                            {cryptoNet ? cryptoNet.symbol : n.kind}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Bottom Composer with Pinned Chips */}
          <div className="border-t border-white/[0.08] bg-[#141418] p-3 space-y-2">
            {(pinnedItems.length > 0 || unpinnedSelectedNodes.length > 0) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {pinnedItems.map((p) => (
                  <span
                    key={`${p.kind}-${p.id}`}
                    className="inline-flex items-center gap-1 rounded-full border border-[#6c8cd5]/35 bg-[#6c8cd5]/15 px-2 py-0.5 text-[10.5px] text-[#c7d6f5]"
                  >
                    {p.kind === 'cluster' ? (
                      <>
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.color }} />
                        <span className="max-w-[120px] truncate font-medium">{p.name}</span>
                        <span className="font-mono text-[9.5px] text-zinc-400">({p.cardIds.length})</span>
                      </>
                    ) : (
                      <>
                        <span className="font-mono text-[9.5px] text-zinc-400">{p.entityKind}</span>
                        <span className="max-w-[130px] truncate font-mono">{p.label}</span>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => onUnpinItem(p.kind, p.id)}
                      className="ml-0.5 text-zinc-400 hover:text-white"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))}

                {unpinnedSelectedNodes.length > 0 && (
                  <button
                    type="button"
                    onClick={pinSelectedFromBoard}
                    className="inline-flex items-center gap-1 rounded-full border border-dashed border-white/20 px-2 py-0.5 text-[10.5px] text-zinc-300 transition hover:border-[#6c8cd5]/60 hover:text-white"
                  >
                    + Выделенные ({unpinnedSelectedNodes.length})
                  </button>
                )}

                {pinnedItems.length > 1 && (
                  <button
                    type="button"
                    onClick={onClearPins}
                    className="text-[10px] text-zinc-500 hover:text-zinc-300"
                  >
                    Очистить
                  </button>
                )}
              </div>
            )}

            <div className="flex items-end gap-1.5 rounded-xl border border-white/[0.08] bg-[#101013] p-1.5 focus-within:border-[#6c8cd5]/60">
              <button
                type="button"
                onClick={() => setPickerOpen((v) => !v)}
                title="Прикрепить карточку или кластер"
                className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition',
                  pickerOpen ? 'bg-[#6c8cd5]/25 text-white' : 'text-zinc-400 hover:bg-white/[0.06] hover:text-white',
                )}
              >
                <Paperclip className="h-4 w-4" />
              </button>
              <textarea
                ref={inputRef}
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    submitMessage();
                  }
                }}
                placeholder="Спросите или поставьте задачу… (Enter)"
                className="max-h-28 min-h-[32px] flex-1 resize-none bg-transparent py-1.5 text-xs text-zinc-100 outline-none placeholder:text-zinc-500"
              />
              <button
                type="button"
                disabled={!draft.trim() || sendMut.isPending}
                onClick={() => submitMessage()}
                title="Отправить (Enter)"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#6c8cd5] text-white transition hover:bg-[#7d9ce0] disabled:opacity-40"
              >
                {sendMut.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>
        </>
      )}
    </aside>
  );
}
