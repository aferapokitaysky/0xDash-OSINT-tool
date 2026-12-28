'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Boxes,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  KeyRound,
  Loader2,
  Maximize2,
  Minimize2,
  Paperclip,
  Send,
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

/** Iconic Gemini 4-point sparkle star logo */
export function GeminiStarIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="gemini-star-grad" x1="2" y1="2" x2="26" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#60a5fa" />
          <stop offset="52%" stopColor="#818cf8" />
          <stop offset="100%" stopColor="#c084fc" />
        </linearGradient>
      </defs>
      <path
        d="M14 2C14.7 9.1 18.9 13.3 26 14C18.9 14.7 14.7 18.9 14 26C13.3 18.9 9.1 14.7 2 14C9.1 13.3 13.3 9.1 14 2Z"
        fill="url(#gemini-star-grad)"
      />
    </svg>
  );
}

interface GeminiModelOption {
  id: string;
  label: string;
  badge: string;
  description: string;
}

const GEMINI_MODELS: GeminiModelOption[] = [
  {
    id: 'gemini-helium',
    label: 'Gemini Helium',
    badge: 'Быстрая',
    description: 'Молниеносные ответы и быстрый разбор доски',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    badge: 'Баланс',
    description: 'Глубокое рассуждение и многошаговые проверки',
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    badge: 'Pro',
    description: 'Максимум аналитики для сложных расследований',
  },
];

const MODEL_STORAGE_KEY = '0xdash:gemini-model';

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
  open,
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
  open: boolean;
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
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    if (typeof window === 'undefined') return 'gemini-helium';
    try {
      const saved = window.localStorage.getItem(MODEL_STORAGE_KEY);
      if (saved && GEMINI_MODELS.some((m) => m.id === saved)) return saved;
    } catch {
      // ignore storage errors
    }
    return 'gemini-helium';
  });
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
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

  // Floating window geometry: spawns full-height along right edge BEHIND the z-30 toolbars
  const [winRect, setWinRect] = useState<{ x: number; y: number; w: number; h: number }>(() => {
    if (typeof window === 'undefined') return { x: 820, y: 12, w: 430, h: 760 };
    const w = Math.min(440, Math.max(340, window.innerWidth - 100));
    const h = Math.max(420, window.innerHeight - 24);
    return { x: Math.max(12, window.innerWidth - w - 12), y: 12, w, h };
  });
  const [isInteracting, setIsInteracting] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const prevRectRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const dragOpRef = useRef<{
    mode: 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
    startX: number;
    startY: number;
    orig: { x: number; y: number; w: number; h: number };
  } | null>(null);

  // Keep window inside viewport on browser resize
  useEffect(() => {
    function handleResize() {
      setWinRect((prev) => {
        const maxW = Math.max(320, window.innerWidth - 24);
        const maxH = Math.max(360, window.innerHeight - 24);
        const w = Math.min(prev.w, maxW);
        const h = Math.min(prev.h, maxH);
        const x = Math.max(12, Math.min(prev.x, window.innerWidth - w - 12));
        const y = Math.max(12, Math.min(prev.y, window.innerHeight - h - 12));
        return { x, y, w, h };
      });
    }
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Global pointer move/up for smooth dragging & resizing
  useEffect(() => {
    function onMove(e: PointerEvent) {
      const op = dragOpRef.current;
      if (!op) return;
      const dx = e.clientX - op.startX;
      const dy = e.clientY - op.startY;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const minW = 320;
      const minH = 360;
      const maxW = vw - 24;
      const maxH = vh - 24;

      if (op.mode === 'move') {
        const nx = Math.max(8, Math.min(vw - op.orig.w - 8, op.orig.x + dx));
        const ny = Math.max(8, Math.min(vh - op.orig.h - 8, op.orig.y + dy));
        setWinRect({ ...op.orig, x: nx, y: ny });
        return;
      }

      let { x, y, w, h } = op.orig;
      if (op.mode.includes('e')) {
        w = Math.max(minW, Math.min(maxW - (x - 12), op.orig.w + dx));
      }
      if (op.mode.includes('s')) {
        h = Math.max(minH, Math.min(maxH - (y - 12), op.orig.h + dy));
      }
      if (op.mode.includes('w')) {
        const nextW = Math.max(minW, Math.min(op.orig.x + op.orig.w - 12, op.orig.w - dx));
        x = op.orig.x + (op.orig.w - nextW);
        w = nextW;
      }
      if (op.mode.includes('n')) {
        const nextH = Math.max(minH, Math.min(op.orig.y + op.orig.h - 12, op.orig.h - dy));
        y = op.orig.y + (op.orig.h - nextH);
        h = nextH;
      }
      setWinRect({ x, y, w, h });
    }
    function onUp() {
      if (!dragOpRef.current) return;
      dragOpRef.current = null;
      setIsInteracting(false);
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  function startWindowOp(
    e: React.PointerEvent,
    mode: 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw',
  ) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setIsExpanded(false);
    setIsInteracting(true);
    dragOpRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...winRect },
    };
  }

  function toggleExpandWindow() {
    if (typeof window === 'undefined') return;
    if (!isExpanded) {
      prevRectRef.current = { ...winRect };
      const sidebarOffset = window.innerWidth >= 1024 ? 256 : 16;
      setWinRect({
        x: sidebarOffset,
        y: 12,
        w: Math.max(420, window.innerWidth - sidebarOffset - 12),
        h: Math.max(420, window.innerHeight - 24),
      });
      setIsExpanded(true);
    } else {
      if (prevRectRef.current) {
        setWinRect(prevRectRef.current);
      } else {
        const w = Math.min(440, Math.max(340, window.innerWidth - 100));
        setWinRect({
          x: Math.max(12, window.innerWidth - w - 12),
          y: 12,
          w,
          h: Math.max(420, window.innerHeight - 24),
        });
      }
      setIsExpanded(false);
    }
  }

  const statusQuery = useQuery({
    queryKey: ['ai-status'],
    queryFn: () => api.aiStatus(),
  });

  useEffect(() => {
    if (!statusQuery.data) return;
    if (statusQuery.data.geminiConfigured) {
      setProvider('gemini');
    } else if (statusQuery.data.ollamaConfigured) {
      setProvider('ollama');
    }
  }, [statusQuery.data]);

  function selectGeminiModel(modelId: string) {
    setProvider('gemini');
    setSelectedModel(modelId);
    setInteractionId(null);
    setModelMenuOpen(false);
    try {
      window.localStorage.setItem(MODEL_STORAGE_KEY, modelId);
    } catch {
      // ignore
    }
  }

  const activeGeminiOption =
    GEMINI_MODELS.find((m) => m.id === selectedModel) ?? GEMINI_MODELS[0];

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
      const activeModel = provider === 'gemini' ? selectedModel : status?.ollamaModel || undefined;
      if (mode === 'analyze') {
        return api.analyzeInvestigation(investigationId, {
          provider,
          language,
          model: activeModel,
        });
      }
      const composed = buildPromptWithContext(userText, pins);
      return api.runAiAgent(investigationId, {
        prompt: composed,
        provider,
        language,
        model: activeModel,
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
      aria-label="AI-ассистент Gemini"
      aria-hidden={!open}
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        left: winRect.x,
        top: winRect.y,
        width: winRect.w,
        height: winRect.h,
      }}
      className={cn(
        'wb-card fixed z-20 flex flex-col overflow-hidden rounded-2xl border border-white/[0.09] bg-[#121216]/95 shadow-[0_24px_80px_-16px_rgba(0,0,0,0.85)] backdrop-blur-xl',
        !isInteracting && 'transition-[opacity,transform,left,top,width,height] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
        open
          ? 'pointer-events-auto translate-y-0 scale-100 opacity-100'
          : 'pointer-events-none translate-y-6 scale-[0.96] opacity-0',
      )}
    >
      {/* 8-way invisible resize handles */}
      <div onPointerDown={(e) => startWindowOp(e, 'n')} className="absolute inset-x-3 top-0 z-20 h-1.5 cursor-ns-resize" />
      <div onPointerDown={(e) => startWindowOp(e, 's')} className="absolute inset-x-3 bottom-0 z-20 h-1.5 cursor-ns-resize" />
      <div onPointerDown={(e) => startWindowOp(e, 'w')} className="absolute inset-y-3 left-0 z-20 w-1.5 cursor-ew-resize" />
      <div onPointerDown={(e) => startWindowOp(e, 'e')} className="absolute inset-y-3 right-0 z-20 w-1.5 cursor-ew-resize" />
      <div onPointerDown={(e) => startWindowOp(e, 'nw')} className="absolute left-0 top-0 z-30 h-3 w-3 cursor-nwse-resize" />
      <div onPointerDown={(e) => startWindowOp(e, 'ne')} className="absolute right-0 top-0 z-30 h-3 w-3 cursor-nesw-resize" />
      <div onPointerDown={(e) => startWindowOp(e, 'sw')} className="absolute bottom-0 left-0 z-30 h-3 w-3 cursor-nesw-resize" />
      <div onPointerDown={(e) => startWindowOp(e, 'se')} className="absolute bottom-0 right-0 z-30 h-3 w-3 cursor-nwse-resize" />

      {/* Draggable Header */}
      <div
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          startWindowOp(e, 'move');
        }}
        onDoubleClick={toggleExpandWindow}
        title="Потяните, чтобы переместить окно (двойной клик — развернуть)"
        className="flex cursor-grab select-none items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-3 active:cursor-grabbing"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#6c8cd5]/35 bg-[#6c8cd5]/10">
            <GeminiStarIcon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="truncate text-sm font-semibold text-white">Gemini AI</h2>
              {status && !neitherConfigured && (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" title="Активен" />
              )}
            </div>
            <p className="truncate text-[10.5px] text-zinc-500">
              {status && !neitherConfigured
                ? provider === 'gemini'
                  ? activeGeminiOption.label
                  : `Ollama · ${status.ollamaModel}`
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
            onClick={toggleExpandWindow}
            title={isExpanded ? 'Восстановить размер окна' : 'Развернуть на весь экран'}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.06] hover:text-white"
          >
            {isExpanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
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
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-[#6c8cd5]/30 bg-[#6c8cd5]/10">
                    <GeminiStarIcon className="h-5 w-5" />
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

            <div className="relative rounded-xl border border-white/[0.08] bg-[#101013] p-1.5 focus-within:border-[#6c8cd5]/60">
              {/* Upward Gemini Model Switcher Popover */}
              {modelMenuOpen && (
                <div className="absolute bottom-full left-0 z-30 mb-2 w-64 rounded-xl border border-white/[0.1] bg-[#16161b] p-1.5 shadow-[0_16px_48px_rgba(0,0,0,0.85)]">
                  <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Модель Gemini
                  </div>
                  {GEMINI_MODELS.map((opt) => {
                    const active = provider === 'gemini' && selectedModel === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => selectGeminiModel(opt.id)}
                        className={cn(
                          'flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition',
                          active ? 'bg-[#6c8cd5]/20 text-white' : 'text-zinc-300 hover:bg-white/[0.06]',
                        )}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-medium">
                            <GeminiStarIcon className="h-3.5 w-3.5 shrink-0" />
                            <span>{opt.label}</span>
                            <span className="rounded bg-white/[0.07] px-1.5 py-0.5 text-[9.5px] font-normal text-zinc-400">
                              {opt.badge}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[10.5px] leading-4 text-zinc-500">{opt.description}</p>
                        </div>
                        {active && <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#98aee2]" />}
                      </button>
                    );
                  })}
                  {status?.ollamaConfigured && (
                    <>
                      <div className="my-1 border-t border-white/[0.07]" />
                      <button
                        type="button"
                        onClick={() => {
                          setProvider('ollama');
                          setInteractionId(null);
                          setModelMenuOpen(false);
                        }}
                        className={cn(
                          'flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition',
                          provider === 'ollama' ? 'bg-[#6c8cd5]/20 text-white' : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200',
                        )}
                      >
                        <span>Ollama ({status.ollamaModel})</span>
                        {provider === 'ollama' && <Check className="h-3.5 w-3.5 text-[#98aee2]" />}
                      </button>
                    </>
                  )}
                </div>
              )}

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
                className="max-h-28 min-h-[34px] w-full resize-none bg-transparent px-2 py-1.5 text-xs text-zinc-100 outline-none placeholder:text-zinc-500"
              />

              {/* Composer bottom toolbar: Attach + Gemini model pill + Language + Send */}
              <div className="mt-1 flex items-center justify-between gap-1.5 border-t border-white/[0.06] pt-1.5">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPickerOpen((v) => !v);
                      setModelMenuOpen(false);
                    }}
                    title="Прикрепить карточку или кластер"
                    className={cn(
                      'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition',
                      pickerOpen ? 'bg-[#6c8cd5]/25 text-white' : 'text-zinc-400 hover:bg-white/[0.06] hover:text-white',
                    )}
                  >
                    <Paperclip className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setModelMenuOpen((v) => !v);
                      setPickerOpen(false);
                    }}
                    title="Выбрать модель Gemini"
                    className={cn(
                      'inline-flex h-7 items-center gap-1.5 rounded-lg border px-2 text-[11px] font-medium transition',
                      modelMenuOpen
                        ? 'border-[#6c8cd5]/50 bg-[#6c8cd5]/20 text-white'
                        : 'border-white/[0.08] bg-white/[0.03] text-zinc-300 hover:border-white/[0.15] hover:bg-white/[0.06] hover:text-white',
                    )}
                  >
                    <GeminiStarIcon className="h-3.5 w-3.5 shrink-0" />
                    <span className="max-w-[125px] truncate">
                      {provider === 'gemini' ? activeGeminiOption.label : `Ollama`}
                    </span>
                    <ChevronUp className={cn('h-3 w-3 text-zinc-400 transition-transform', modelMenuOpen && 'rotate-180')} />
                  </button>

                  <button
                    type="button"
                    onClick={() => setLanguage((l) => (l === 'ru' ? 'en' : 'ru'))}
                    title="Язык ответов (RU / EN)"
                    className="h-7 rounded-lg px-1.5 font-mono text-[10px] text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-100"
                  >
                    {language.toUpperCase()}
                  </button>
                </div>

                <button
                  type="button"
                  disabled={!draft.trim() || sendMut.isPending}
                  onClick={() => submitMessage()}
                  title="Отправить (Enter)"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#6c8cd5] text-white transition hover:bg-[#7d9ce0] disabled:opacity-40"
                >
                  {sendMut.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </aside>
  );
}
