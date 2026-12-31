'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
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
  RefreshCw,
  Search,
  Send,
  Sparkles,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import {
  api,
  type AiAnalysisResult,
  type AiModelOption,
  type BoardCluster,
  type GraphNode,
} from '@/lib/api';
import type { AiProgressEvent } from '@/lib/realtime';
import { useAuth } from '@/components/providers';
import { Badge, Button, GlassSelect, QueryError, Skeleton } from '@/components/ui/primitives';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { CryptoLogo, resolveNodeCryptoNetworks } from './crypto-badge';
import { cn } from '@/lib/utils';

/** Official 4-color Google Gemini sparkle star logo (matching Antigravity) */
export function GeminiStarIcon({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, '');
  const clipId = `gem-clip-${uid}`;
  const redId = `gem-red-${uid}`;
  const blueId = `gem-blue-${uid}`;
  const greenId = `gem-green-${uid}`;
  const yellowId = `gem-yellow-${uid}`;
  return (
    <svg viewBox="0 0 28 28" fill="none" aria-hidden="true" className={className}>
      <defs>
        <clipPath id={clipId}>
          <path d="M14 1.5C14.75 9.15 18.85 13.25 26.5 14C18.85 14.75 14.75 18.85 14 26.5C13.25 18.85 9.15 14.75 1.5 14C9.15 13.25 13.25 9.15 14 1.5Z" />
        </clipPath>
        <radialGradient id={redId} cx="50%" cy="6%" r="65%">
          <stop offset="0%" stopColor="#EA4335" />
          <stop offset="100%" stopColor="#EA4335" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={blueId} cx="94%" cy="50%" r="70%">
          <stop offset="0%" stopColor="#4285F4" />
          <stop offset="100%" stopColor="#4285F4" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={greenId} cx="50%" cy="94%" r="65%">
          <stop offset="0%" stopColor="#34A853" />
          <stop offset="100%" stopColor="#34A853" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={yellowId} cx="6%" cy="50%" r="65%">
          <stop offset="0%" stopColor="#FBBC04" />
          <stop offset="100%" stopColor="#FBBC04" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect x="0" y="0" width="28" height="28" fill="#4285F4" />
        <rect x="0" y="0" width="28" height="28" fill={`url(#${redId})`} />
        <rect x="0" y="0" width="28" height="28" fill={`url(#${yellowId})`} />
        <rect x="0" y="0" width="28" height="28" fill={`url(#${greenId})`} />
        <rect x="0" y="0" width="28" height="28" fill={`url(#${blueId})`} />
      </g>
    </svg>
  );
}

const FALLBACK_MODELS: AiModelOption[] = [
  {
    id: 'gemini-2.5-flash',
    displayName: 'Gemini 2.5 Flash',
    description: 'Сбалансированное рассуждение с thinking и многошаговым OSINT',
    category: 'flash',
    badge: 'Recommended',
    inputTokenLimit: 1_048_576,
  },
  {
    id: 'gemini-2.5-pro',
    displayName: 'Gemini 2.5 Pro',
    description: 'Максимум аналитики для сложных расследований',
    category: 'pro',
    badge: 'Pro',
    inputTokenLimit: 1_048_576,
  },
  {
    id: 'gemini-2.0-flash',
    displayName: 'Gemini 2.0 Flash',
    description: 'Быстрые ответы и резервная модель при лимитах',
    category: 'flash',
    badge: 'Fast',
    inputTokenLimit: 1_048_576,
  },
];

const MODEL_STORAGE_KEY = '0xdash:gemini-model';
const WIDTH_STORAGE_KEY = '0xdash:ai-pane-width';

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

function formatContextLimit(limit?: number): string | null {
  if (!limit || limit <= 0) return null;
  if (limit >= 1_000_000) return `${Math.round(limit / 1_000_000)}M`;
  if (limit >= 1_000) return `${Math.round(limit / 1_000)}K`;
  return String(limit);
}

const CATEGORY_LABELS: Record<AiModelOption['category'], string> = {
  pro: 'Флагманы / Pro',
  flash: 'Быстрые / Flash',
  preview: 'Preview & Thinking',
  other: 'Другие модели',
};

export function AiAnalystModal({
  open,
  investigationId,
  investigationTitle,
  nodes,
  clusters,
  selectedIds,
  pinnedItems,
  liveProgress = [],
  onClearLiveProgress,
  onFocusCard,
  onPinItems,
  onUnpinItem,
  onClearPins,
  onAddNote,
  onBoardMutated,
  onLiveSync,
  onClose,
}: {
  open: boolean;
  investigationId: string;
  investigationTitle: string;
  nodes: GraphNode[];
  clusters: BoardCluster[];
  selectedIds: string[];
  pinnedItems: PinnedChatItem[];
  liveProgress?: AiProgressEvent[];
  onClearLiveProgress?: () => void;
  onFocusCard?: (cardId: string) => void;
  onPinItems: (items: PinnedChatItem[]) => void;
  onUnpinItem: (kind: PinnedChatItem['kind'], id: string) => void;
  onClearPins: () => void;
  onAddNote: (title: string, body: string) => void;
  onBoardMutated?: () => void;
  onLiveSync?: () => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const isAdmin = session?.role === 'ADMIN';
  const abortRef = useRef<AbortController | null>(null);

  const [provider, setProvider] = useState<'gemini' | 'ollama'>('gemini');
  const [language, setLanguage] = useState<'ru' | 'uk' | 'en'>('ru');
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    if (typeof window === 'undefined') return 'gemini-2.5-flash';
    try {
      const saved = window.localStorage.getItem(MODEL_STORAGE_KEY);
      if (saved && saved.trim() && saved !== 'gemini-helium') return saved.trim();
    } catch {
      // ignore
    }
    return 'gemini-2.5-flash';
  });
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState('');
  const [modelCatFilter, setModelCatFilter] = useState<'all' | AiModelOption['category']>('all');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [quickGeminiKey, setQuickGeminiKey] = useState('');
  const [probedModels, setProbedModels] = useState<AiModelOption[] | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [probingKey, setProbingKey] = useState(false);
  const [draft, setDraft] = useState('');
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const hydratedInvRef = useRef<string | null>(null);
  const [expandedReportId, setExpandedReportId] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [notedMsgIds, setNotedMsgIds] = useState<Set<string>>(() => new Set());
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const activeInvRef = useRef(investigationId);
  activeInvRef.current = investigationId;

  // Resizable full-height left split-pane width (Antigravity-style: zero overlap with whiteboard)
  const [paneWidth, setPaneWidth] = useState<number>(() => {
    if (typeof window === 'undefined') return 420;
    try {
      const saved = Number(window.localStorage.getItem(WIDTH_STORAGE_KEY));
      if (!Number.isNaN(saved) && saved >= 320 && saved <= 760) return saved;
    } catch {
      // ignore
    }
    return 420;
  });
  const [isResizing, setIsResizing] = useState(false);
  const [isWide, setIsWide] = useState(false);
  const prevWidthRef = useRef<number>(420);
  const resizeRef = useRef<{ startX: number; origW: number } | null>(null);

  const feedRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const modelPopoverRef = useRef<HTMLDivElement | null>(null);
  const pickerPopoverRef = useRef<HTMLDivElement | null>(null);

  // Close model & picker popovers on outside click or Escape
  useEffect(() => {
    if (!modelMenuOpen && !pickerOpen) return;
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (modelMenuOpen && modelPopoverRef.current && !modelPopoverRef.current.contains(target)) {
        setModelMenuOpen(false);
      }
      if (pickerOpen && pickerPopoverRef.current && !pickerPopoverRef.current.contains(target)) {
        setPickerOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setModelMenuOpen(false);
        setPickerOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey, true);
    };
  }, [modelMenuOpen, pickerOpen]);

  // Clamp split-pane width when browser window shrinks
  useEffect(() => {
    function onWinResize() {
      const maxW = Math.min(760, Math.max(320, window.innerWidth - 360));
      setPaneWidth((prev) => (prev > maxW ? maxW : prev));
    }
    window.addEventListener('resize', onWinResize);
    return () => window.removeEventListener('resize', onWinResize);
  }, []);

  useEffect(() => {
    if (!isResizing) return;
    let latestWidth = paneWidth;
    function onMove(e: PointerEvent) {
      if (!resizeRef.current) return;
      const dx = e.clientX - resizeRef.current.startX;
      const maxW = Math.min(780, Math.max(420, window.innerWidth - 360));
      const next = Math.max(320, Math.min(maxW, resizeRef.current.origW + dx));
      latestWidth = next;
      setPaneWidth(next);
    }
    function onUp() {
      if (!resizeRef.current) return;
      resizeRef.current = null;
      setIsResizing(false);
      try {
        window.localStorage.setItem(WIDTH_STORAGE_KEY, String(latestWidth));
      } catch {
        // ignore
      }
    }
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isResizing]);

  function startResize(e: React.PointerEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    window.getSelection()?.removeAllRanges();
    setIsWide(false);
    setIsResizing(true);
    resizeRef.current = { startX: e.clientX, origW: paneWidth };
  }

  function toggleWide() {
    if (!isWide) {
      prevWidthRef.current = paneWidth;
      const target = Math.min(720, Math.max(480, Math.round(window.innerWidth * 0.48)));
      setPaneWidth(target);
      setIsWide(true);
    } else {
      setPaneWidth(prevWidthRef.current || 420);
      setIsWide(false);
    }
  }

  const statusQuery = useQuery({
    queryKey: ['ai-status'],
    queryFn: () => api.aiStatus(),
  });

  const chatHistoryQuery = useQuery({
    queryKey: ['ai-chat', investigationId],
    queryFn: () => api.getAiChatHistory(investigationId),
    enabled: Boolean(investigationId),
    staleTime: 30_000,
  });

  const clearLiveProgressRef = useRef(onClearLiveProgress);
  clearLiveProgressRef.current = onClearLiveProgress;

  // Reset local chat state and abort any in-flight request ONLY when switching investigations
  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    clearLiveProgressRef.current?.();
    hydratedInvRef.current = null;
    setMessages([]);
    setInteractionId(null);
    setNotedMsgIds(new Set());
  }, [investigationId]);

  // Hydrate messages & interactionId from PostgreSQL once loaded for the current investigation
  useEffect(() => {
    if (!chatHistoryQuery.data || hydratedInvRef.current === investigationId) return;
    hydratedInvRef.current = investigationId;
    const restored = (chatHistoryQuery.data.messages ?? []) as unknown as ChatMessage[];
    if (restored.length > 0) {
      setMessages(restored);
    }
    if (chatHistoryQuery.data.interactionId) {
      setInteractionId(chatHistoryQuery.data.interactionId);
    }
  }, [chatHistoryQuery.data, investigationId]);

  function persistChatToDb(nextMessages: ChatMessage[], nextInteractionId: string | null) {
    if (!investigationId) return;
    api
      .saveAiChatHistory(investigationId, {
        messages: nextMessages.slice(-100) as unknown as Array<{
          id: string;
          role: 'user' | 'assistant';
          text: string;
          pinned?: Array<Record<string, unknown>>;
          result?: AiAnalysisResult;
          createdAt: string;
          error?: string;
        }>,
        interactionId: nextInteractionId,
      })
      .then(() => {
        queryClient.setQueryData(['ai-chat', investigationId], {
          messages: nextMessages.slice(-100),
          interactionId: nextInteractionId,
          updatedAt: new Date().toISOString(),
        });
      })
      .catch(() => {
        // ignore transient network errors on background save
      });
  }

  const modelsQuery = useQuery({
    queryKey: ['ai-models'],
    queryFn: () => api.aiModels(),
    staleTime: 5 * 60_000,
    enabled: open,
  });

  const availableModels = useMemo(() => {
    const live = modelsQuery.data?.models;
    return live && live.length > 0 ? live : FALLBACK_MODELS;
  }, [modelsQuery.data]);

  const activeModelOption = useMemo(() => {
    const exact = availableModels.find((m) => m.id === selectedModel);
    if (exact) return exact;
    return {
      id: selectedModel,
      displayName: selectedModel,
      description: '',
      category: 'other' as const,
      badge: 'Gemini',
    };
  }, [availableModels, selectedModel]);

  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    return availableModels.filter((m) => {
      if (modelCatFilter !== 'all' && m.category !== modelCatFilter) return false;
      if (!q) return true;
      return (
        m.id.toLowerCase().includes(q) ||
        m.displayName.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.badge.toLowerCase().includes(q)
      );
    });
  }, [availableModels, modelSearch, modelCatFilter]);

  const groupedModels = useMemo(() => {
    const order: AiModelOption['category'][] = ['pro', 'flash', 'preview', 'other'];
    return order
      .map((cat) => ({
        category: cat,
        label: CATEGORY_LABELS[cat],
        items: filteredModels.filter((m) => m.category === cat),
      }))
      .filter((g) => g.items.length > 0);
  }, [filteredModels]);

  useEffect(() => {
    if (!statusQuery.data) return;
    if (statusQuery.data.geminiConfigured) {
      setProvider('gemini');
    } else if (statusQuery.data.ollamaConfigured) {
      setProvider('ollama');
    }
  }, [statusQuery.data]);

  // Auto-grow composer textarea up to 112px
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [draft]);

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

  const status = statusQuery.data;
  const neitherConfigured =
    status !== undefined && !status.geminiConfigured && !status.ollamaConfigured;
  const selectedProviderConfigured = status
    ? provider === 'gemini'
      ? status.geminiConfigured
      : status.ollamaConfigured
    : false;

  // Auto-probe available generative models as soon as an admin pastes a Gemini API key
  useEffect(() => {
    const clean = quickGeminiKey.trim();
    if (clean.length < 20) {
      setProbedModels(null);
      setProbeError(null);
      setProbingKey(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setProbingKey(true);
      setProbeError(null);
      try {
        const res = await api.probeAiModels(clean);
        if (cancelled) return;
        setProbedModels(res.models);
        if (res.models.length > 0 && !res.models.some((m) => m.id === selectedModel)) {
          const preferred =
            res.models.find((m) => m.id.includes('flash')) ??
            res.models.find((m) => m.id.includes('pro')) ??
            res.models[0];
          if (preferred) selectGeminiModel(preferred.id);
        }
      } catch (err) {
        if (cancelled) return;
        setProbedModels(null);
        setProbeError(err instanceof Error ? err.message : 'Не удалось проверить ключ');
      } finally {
        if (!cancelled) setProbingKey(false);
      }
    }, 450);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickGeminiKey]);

  // If live models load and current selectedModel isn't in the live list, auto-select the best live model
  useEffect(() => {
    if (modelsQuery.data?.source !== 'live') return;
    const live = modelsQuery.data.models;
    if (live.length === 0) return;
    if (!live.some((m) => m.id === selectedModel)) {
      const preferred =
        live.find((m) => m.id.includes('flash')) ??
        live.find((m) => m.id.includes('pro')) ??
        live[0];
      if (preferred) selectGeminiModel(preferred.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelsQuery.data]);

  const saveQuickKeyMut = useMutation({
    mutationFn: () =>
      api.setAiConfig({
        geminiApiKey: quickGeminiKey.trim(),
        geminiModel: selectedModel || undefined,
      }),
    onSuccess: () => {
      if (probedModels && probedModels.length > 0) {
        queryClient.setQueryData(['ai-models'], {
          source: 'live',
          fetchedAt: new Date().toISOString(),
          models: probedModels,
        });
      }
      setQuickGeminiKey('');
      setProbedModels(null);
      setProbeError(null);
      queryClient.invalidateQueries({ queryKey: ['ai-status'] });
      queryClient.invalidateQueries({ queryKey: ['ai-models'] });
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
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      onClearLiveProgress?.();
      const reqInvId = investigationId;
      const activeModel = provider === 'gemini' ? selectedModel : status?.ollamaModel || undefined;
      if (mode === 'analyze') {
        const res = await api.analyzeInvestigation(
          reqInvId,
          {
            provider,
            language,
            model: activeModel,
          },
          ctrl.signal,
        );
        return { res, reqInvId };
      }
      const composed = buildPromptWithContext(userText, pins).slice(0, 23_500);
      const res = await api.runAiAgent(
        reqInvId,
        {
          prompt: composed,
          provider,
          language,
          model: activeModel || undefined,
          maxIterations: 12,
          previousInteractionId: interactionId || undefined,
        },
        ctrl.signal,
      );
      return { res, reqInvId };
    },
    onSuccess: ({ res: data, reqInvId }) => {
      if (activeInvRef.current !== reqInvId) return;
      const nextInteraction = data.interactionId || interactionId;
      if (data.interactionId) setInteractionId(data.interactionId);
      setMessages((prev) => {
        const next: ChatMessage[] = [
          ...prev,
          {
            id: `ai-${Date.now()}`,
            role: 'assistant',
            text: data.summary,
            result: data,
            createdAt: data.generatedAt || new Date().toISOString(),
          },
        ];
        persistChatToDb(next, nextInteraction);
        return next;
      });
      if (data.boardMutated) onBoardMutated?.();
    },
    onError: (err) => {
      const isAborted =
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && (/abort/i.test(err.name) || /abort/i.test(err.message)));
      if (isAborted) {
        onClearLiveProgress?.();
        return;
      }
      setMessages((prev) => {
        const next: ChatMessage[] = [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            text: '',
            error: err instanceof Error ? err.message : 'Не удалось выполнить запрос к AI-ассистенту',
            createdAt: new Date().toISOString(),
          },
        ];
        persistChatToDb(next, interactionId);
        return next;
      });
      // Refresh board in case the agent already created entities/clusters before failing
      onBoardMutated?.();
    },
  });

  // Sticky-bottom auto-scroll reacting to messages & live tool progress
  useEffect(() => {
    const el = feedRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    if (nearBottom || sendMut.isPending) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  }, [messages, liveProgress, sendMut.isPending]);

  // Real-time fallback sync while AI agent is actively running (complements instant WebSocket board.updated events)
  useEffect(() => {
    if (!sendMut.isPending || !onLiveSync) return;
    const timer = window.setInterval(() => {
      onLiveSync();
    }, 1800);
    return () => window.clearInterval(timer);
  }, [sendMut.isPending, onLiveSync]);

  function submitMessage(textOverride?: string, mode: 'agent' | 'analyze' = 'agent') {
    const clean = (textOverride ?? draft).trim();
    if (!clean || sendMut.isPending || neitherConfigured || !selectedProviderConfigured) return;
    const currentPins = [...pinnedItems];
    const next: ChatMessage[] = [
      ...messages,
      {
        id: `usr-${Date.now()}`,
        role: 'user',
        text: clean,
        pinned: currentPins,
        createdAt: new Date().toISOString(),
      },
    ];
    setMessages(next);
    persistChatToDb(next, interactionId);
    if (!textOverride) setDraft('');
    setPickerOpen(false);
    setModelMenuOpen(false);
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
    setNotedMsgIds((prev) => {
      const next = new Set(prev);
      next.add(msgId);
      return next;
    });
  }

  return (
    <aside
      aria-label="Gemini AI"
      onPointerDown={(e) => e.stopPropagation()}
      style={{ width: open ? paneWidth : 0 }}
      className={cn(
        'relative z-30 flex h-full shrink-0 flex-col overflow-hidden bg-[#121216] select-text',
        open ? 'border-r border-white/[0.08] opacity-100' : 'border-r-0 opacity-0 pointer-events-none',
        !isResizing && 'transition-[width,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]',
      )}
    >
      {/* Right-edge resize divider handle (Antigravity split-pane style) */}
      {open && (
        <div
          onPointerDown={startResize}
          title="Потяните, чтобы изменить ширину чата"
          className={cn(
            'group absolute inset-y-0 right-0 z-40 w-1.5 cursor-col-resize transition-colors',
            isResizing ? 'bg-[#6c8cd5]/60' : 'hover:bg-[#6c8cd5]/40',
          )}
        />
      )}

      {/* Inner fixed-width wrapper so content never squishes during open/close animation */}
      <div style={{ width: paneWidth }} className="flex h-full flex-col">
        {/* Header */}
        <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-white/[0.07] bg-[#121216]/90 px-3.5 backdrop-blur-md select-none">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-white/[0.09] bg-gradient-to-br from-white/[0.07] to-white/[0.02] shadow-inner">
              <GeminiStarIcon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate text-[13px] font-semibold tracking-tight text-white">Gemini AI</h2>

              </div>
              <p className="truncate text-[10px] text-zinc-500">{investigationTitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-0.5">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClearOpen(true)}
                title="Новый диалог (очистить историю)"
                aria-label="Очистить историю чата"
                className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-white/[0.06] hover:text-zinc-200"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={toggleWide}
              title={isWide ? 'Обычная ширина' : 'Расширить панель'}
              className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.06] hover:text-white"
            >
              {isWide ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Закрыть панель чата"
              className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.06] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Main Content Area: Activation Gate OR Chat Feed */}
        {neitherConfigured ? (
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.09] bg-white/[0.04]">
              <KeyRound className="h-5 w-5 text-[#98aee2]" />
            </div>
            <h3 className="mt-4 text-sm font-semibold text-white">AI-ассистент не активирован</h3>
            <p className="mt-1.5 max-w-xs text-xs leading-5 text-zinc-400">
              {isAdmin
                ? 'Вставьте API-ключ Gemini ниже — чат и список моделей сразу станут доступны без перезапуска.'
                : 'Попросите администратора добавить API-ключ Gemini в разделе «Провайдеры».'}
            </p>

            {isAdmin && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (quickGeminiKey.trim().length < 10 || saveQuickKeyMut.isPending) return;
                  saveQuickKeyMut.mutate();
                }}
                className="mt-5 w-full space-y-2.5 text-left"
              >
                <input
                  type="password"
                  value={quickGeminiKey}
                  onChange={(e) => setQuickGeminiKey(e.target.value)}
                  placeholder="Вставьте Gemini API Key (AIzaSy…)"
                  className="field w-full py-2 font-mono text-xs"
                />

                {/* Live probed models preview right after pasting the API key */}
                {probingKey && (
                  <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[11px] text-zinc-300">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6c8cd5]" />
                    <span>Проверяю ключ и доступные генеративные модели…</span>
                  </div>
                )}

                {probeError && !probingKey && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span className="break-words">{probeError}</span>
                  </div>
                )}

                {probedModels && probedModels.length > 0 && !probingKey && (
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300">
                        <Check className="h-3.5 w-3.5" />
                        Ключ действителен · доступно {probedModels.length} моделей
                      </span>
                    </div>
                    <div className="wb-scroll flex max-h-32 flex-wrap gap-1.5 overflow-y-auto pr-1">
                      {probedModels.map((m) => {
                        const active = selectedModel === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => selectGeminiModel(m.id)}
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] transition',
                              active
                                ? 'border-[#6c8cd5]/60 bg-[#6c8cd5]/25 text-white'
                                : 'border-white/[0.08] bg-black/25 text-zinc-300 hover:border-white/20 hover:text-white',
                            )}
                          >
                            <GeminiStarIcon className="h-2.5 w-2.5 shrink-0" />
                            <span className="max-w-[140px] truncate">{m.displayName}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <Button
                  type="submit"
                  variant="primary"
                  loading={saveQuickKeyMut.isPending}
                  disabled={quickGeminiKey.trim().length < 10 || probingKey}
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
            <div ref={feedRef} className="wb-scroll min-h-0 flex-1 space-y-3.5 overflow-x-hidden overflow-y-auto px-4 py-4">
              {chatHistoryQuery.isLoading && messages.length === 0 ? (
                <div className="space-y-3 py-4">
                  <Skeleton className="h-12 w-3/4" />
                  <Skeleton className="ml-auto h-10 w-2/3" />
                  <Skeleton className="h-20 w-5/6" />
                </div>
              ) : messages.length === 0 ? (
                <div className="flex h-full flex-col justify-center gap-6 py-6">
                  <div className="text-center">
                    <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03]">
                      <GeminiStarIcon className="h-6 w-6" />
                    </div>
                    <h3 className="mt-3.5 text-sm font-semibold tracking-tight text-white">
                      Что нужно проверить?
                    </h3>
                    <p className="mx-auto mt-1 max-w-[260px] text-[11px] leading-4 text-zinc-500">
                      Задайте вопрос или прикрепите карточку, чтобы добавить её в контекст.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    {[
                      {
                        label: 'Полный разбор текущей доски',
                        sub: 'Гипотезы, риски и следующие шаги',
                        mode: 'analyze' as const,
                      },
                      {
                        label: 'Найти скрытые связи и нанести на граф',
                        sub: 'Корреляции между индикаторами и кластерами',
                        mode: 'agent' as const,
                      },
                      {
                        label: 'Проверить неизученные узлы',
                        sub: 'Обогатить карточки и добавить сводку',
                        mode: 'agent' as const,
                      },
                    ].map((q) => (
                      <button
                        key={q.label}
                        type="button"
                        disabled={sendMut.isPending || neitherConfigured || !selectedProviderConfigured}
                        onClick={() => submitMessage(q.label, q.mode)}
                        className="group flex w-full items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-left transition-colors hover:border-[#6c8cd5]/35 hover:bg-[#6c8cd5]/[0.07] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6c8cd5] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-zinc-200 transition group-hover:text-white">
                            {q.label}
                          </div>
                          <div className="mt-0.5 text-[10.5px] text-zinc-500">{q.sub}</div>
                        </div>
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-zinc-500 transition group-hover:text-[#98aee2]" />
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={cn(
                      'animate-fade-up flex min-w-0 flex-col gap-1.5',
                      msg.role === 'user' ? 'items-end' : 'items-start',
                    )}
                  >
                    {msg.role === 'user' ? (
                      <div className="max-w-[90%] space-y-1.5 rounded-xl rounded-tr-sm border border-white/[0.1] bg-[#25272e] px-3.5 py-2.5 text-xs text-zinc-100">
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
                                  <span>{language === 'uk' ? 'Виконано дій' : language === 'en' ? 'Actions completed' : 'Выполнено действий'}: {msg.result.actions.length}</span>
                                  {msg.result.boardMutated && (
                                    <span className="text-emerald-400">
                                      {language === 'uk' ? 'Дошка оновлена' : language === 'en' ? 'Board updated' : 'Доска обновлена'}
                                    </span>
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
                                {msg.result.hypotheses.map((h, idx) => {
                                  const rawH = h as unknown;
                                  const title = typeof rawH === 'string' ? rawH : (h.title || h.reasoning || 'Гипотеза');
                                  const conf = typeof rawH === 'string' ? 'medium' : (h.confidence ?? 'medium');
                                  const reasoning = typeof rawH === 'string' ? '' : (h.reasoning || '');
                                  return (
                                    <div
                                      key={idx}
                                      className="space-y-1 rounded-lg border border-white/[0.06] bg-[#121216]/80 p-2"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-medium text-white">{title}</span>
                                        <Badge
                                          value={String(conf)}
                                          className={confidenceBadgeClass(conf)}
                                        />
                                      </div>
                                      {reasoning && (
                                        <p className="text-[11px] leading-4 text-zinc-400">{reasoning}</p>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {msg.result && msg.result.nextSteps.length > 0 && (
                              <div className="space-y-1.5 pt-1">
                                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                                  Следующие шаги (клик — запустить)
                                </span>
                                <div className="flex flex-col gap-1">
                                  {msg.result.nextSteps.map((s, idx) => (
                                    <button
                                      key={idx}
                                      type="button"
                                      disabled={sendMut.isPending}
                                      onClick={() => submitMessage(s)}
                                      className="flex items-start gap-1.5 rounded-lg border border-white/[0.06] bg-white/[0.03] px-2.5 py-1.5 text-left text-[11px] text-zinc-200 transition hover:border-[#6c8cd5]/50 hover:bg-[#6c8cd5]/15 hover:text-white disabled:opacity-50"
                                    >
                                      <span className="shrink-0 text-[#98aee2]">→</span>
                                      <span>{s}</span>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}

                            {msg.result && onFocusCard && (() => {
                              const hay = `${msg.text} ${msg.result?.reportMarkdown ?? ''}`.toLowerCase();
                              const mentioned = nodes.filter(
                                (n) => n.label && n.label.length >= 4 && hay.includes(n.label.toLowerCase()),
                              ).slice(0, 6);
                              if (mentioned.length === 0) return null;
                              return (
                                <div className="flex flex-wrap items-center gap-1 pt-1">
                                  <span className="mr-0.5 text-[9.5px] uppercase tracking-wider text-zinc-500">На доске:</span>
                                  {mentioned.map((n) => (
                                    <button
                                      key={n.id}
                                      type="button"
                                      onClick={() => onFocusCard(n.id)}
                                      title={`Показать ${n.label} на доске`}
                                      className="inline-flex max-w-[170px] items-center gap-1 truncate rounded-md border border-[#6c8cd5]/30 bg-[#6c8cd5]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#b4c8f5] transition hover:border-[#6c8cd5]/60 hover:bg-[#6c8cd5]/20 hover:text-white"
                                    >
                                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#6c8cd5]" />
                                      <span className="truncate">{n.label}</span>
                                    </button>
                                  ))}
                                </div>
                              );
                            })()}

                            {msg.result && (
                              <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2">
                                <button
                                  type="button"
                                  onClick={() => addReplyAsNote(msg.id, msg.result!)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2 py-1 text-[10.5px] text-zinc-300 transition hover:bg-white/[0.08] hover:text-white"
                                >
                                  {notedMsgIds.has(msg.id) ? (
                                    <Check className="h-3 w-3 text-emerald-400" />
                                  ) : (
                                    <StickyNote className="h-3 w-3 text-[#98aee2]" />
                                  )}
                                  {notedMsgIds.has(msg.id) ? 'Добавлено' : 'На доску'}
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
                              <pre className="wb-scroll max-h-56 max-w-full overflow-auto whitespace-pre-wrap break-words rounded-xl border border-white/[0.06] bg-[#101014] p-2.5 font-mono text-[10.5px] leading-5 text-zinc-300">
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
                <div className="space-y-2 rounded-2xl rounded-tl-sm border border-[#6c8cd5]/25 bg-[#16171e] px-3.5 py-2.5 text-xs text-zinc-300">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#6c8cd5]" />
                      <span className="font-medium text-zinc-100">
                        {liveProgress.length > 0
                          ? language === 'en'
                            ? `Working (steps: ${liveProgress.filter((p) => p.phase === 'tool_done').length})…`
                            : language === 'uk' ? `Асистент працює (кроків: ${liveProgress.filter((p) => p.phase === 'tool_done').length})…`
                            : `Ассистент работает (шагов: ${liveProgress.filter((p) => p.phase === 'tool_done').length})…`
                          : messages.length > 1
                            ? language === 'en'
                              ? 'Checking board updates and continuing…'
                              : language === 'uk' ? 'Перевіряю оновлення дошки та продовжую…'
                              : 'Сверяю обновления доски и продолжаю…'
                            : language === 'en'
                              ? 'Analyzing request and board context…'
                              : language === 'uk' ? 'Аналізую запит і контекст дошки…'
                              : 'Анализирую запрос и контекст доски…'}
                      </span>
                    </div>
                  </div>
                  {liveProgress.length > 0 && (
                    <div role="status" aria-live="polite" className="wb-scroll max-h-36 space-y-1 overflow-y-auto border-t border-white/[0.06] pt-1.5">
                      {liveProgress.slice(-8).map((ev, idx) => (
                        <div key={`${ev.at ?? idx}-${idx}`} className="flex items-start gap-1.5 text-[11px] leading-4 text-zinc-300">
                          <span
                            className={cn(
                              'mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full',
                              ev.phase === 'tool_start'
                                ? 'animate-pulse bg-[#6c8cd5]'
                                : ev.ok === false
                                  ? 'bg-rose-400'
                                  : 'bg-emerald-400',
                            )}
                          />
                          <span className="min-w-0 flex-1 break-words">{ev.summary}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Context Picker Popover (Clusters & Entities) */}
            {pickerOpen && (
              <div
                ref={pickerPopoverRef}
                className="mx-3 mb-2 rounded-xl border border-white/[0.1] bg-[#16161b] p-2.5 shadow-2xl"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-zinc-200">Закрепить в чате</span>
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

            {/* Bottom Composer with Pinned Chips & Antigravity-style Gemini Model Picker */}
            <div className="shrink-0 space-y-2 border-t border-white/[0.08] bg-[#141418] p-3">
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

              <div
                ref={modelPopoverRef}
                className="relative rounded-xl border border-white/[0.09] bg-[#16161b] p-2 shadow-[0_8px_28px_rgba(0,0,0,0.25)] transition-[border-color,box-shadow] focus-within:border-[#6c8cd5]/50 focus-within:shadow-[0_0_0_3px_rgba(108,140,213,0.12)]"
              >
                {/* Compact Antigravity-style Gemini Model Picker Popover (anchored cleanly above pill, NOT full width) */}
                {modelMenuOpen && (
                  <div className="animate-scale-up absolute bottom-full left-0 z-40 mb-2 w-[268px] max-w-[calc(100%-4px)] overflow-hidden rounded-2xl border border-white/[0.11] bg-[#18181f]/98 shadow-[0_18px_48px_rgba(0,0,0,0.85)] backdrop-blur-xl">
                    {/* Compact Header + Search */}
                    <div className="border-b border-white/[0.07] p-2 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 px-1">
                        <div className="flex items-center gap-1.5">
                          <GeminiStarIcon className="h-3.5 w-3.5" />
                          <span className="text-[11px] font-semibold text-white">Модель</span>
                          <span className="rounded-full bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9px] text-zinc-400">
                            {availableModels.length}
                          </span>
                          {modelsQuery.data?.source === 'live' && (
                            <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[8.5px] font-medium text-emerald-300">
                              API
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => modelsQuery.refetch()}
                          title="Обновить список моделей"
                          className="rounded-md p-1 text-zinc-400 transition hover:bg-white/[0.07] hover:text-white"
                        >
                          <RefreshCw className={cn('h-3 w-3', modelsQuery.isFetching && 'animate-spin')} />
                        </button>
                      </div>

                      {availableModels.length > 4 && (
                        <>
                          <div className="flex items-center gap-1.5 rounded-lg border border-white/[0.07] bg-[#111116] px-2 py-1">
                            <Search className="h-3 w-3 shrink-0 text-zinc-500" />
                            <input
                              type="text"
                              value={modelSearch}
                              onChange={(e) => setModelSearch(e.target.value)}
                              placeholder="Поиск…"
                              className="w-full bg-transparent text-[11px] text-zinc-100 outline-none placeholder:text-zinc-500"
                            />
                            {modelSearch && (
                              <button
                                type="button"
                                onClick={() => setModelSearch('')}
                                className="text-zinc-500 hover:text-white"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </div>

                          <div className="flex items-center gap-0.5">
                            {(
                              [
                                ['all', 'Все'],
                                ['pro', 'Pro'],
                                ['flash', 'Flash'],
                                ['preview', 'Preview'],
                              ] as const
                            ).map(([cat, lbl]) => (
                              <button
                                key={cat}
                                type="button"
                                onClick={() => setModelCatFilter(cat)}
                                className={cn(
                                  'rounded-full px-2 py-0.5 text-[9.5px] font-medium transition',
                                  modelCatFilter === cat
                                    ? 'bg-[#6c8cd5]/25 text-white'
                                    : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200',
                                )}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>

                    {/* Compact Scrollable Models List */}
                    <div className="wb-scroll max-h-56 overflow-y-auto p-1 space-y-1.5">
                      {groupedModels.length === 0 ? (
                        <p className="px-2 py-3 text-center text-[11px] text-zinc-500">
                          Ничего не найдено
                        </p>
                      ) : (
                        groupedModels.map((group) => (
                          <div key={group.category} className="space-y-0.5">
                            <div className="px-2 pt-1 text-[9px] font-semibold uppercase tracking-wider text-zinc-500">
                              {group.label}
                            </div>
                            {group.items.map((opt) => {
                              const active = provider === 'gemini' && selectedModel === opt.id;
                              const ctx = formatContextLimit(opt.inputTokenLimit);
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => selectGeminiModel(opt.id)}
                                  title={opt.id}
                                  className={cn(
                                    'flex w-full items-center justify-between gap-1.5 rounded-lg px-2 py-1.5 text-left transition',
                                    active
                                      ? 'bg-[#6c8cd5]/20 text-white'
                                      : 'text-zinc-300 hover:bg-white/[0.06]',
                                  )}
                                >
                                  <div className="flex min-w-0 items-center gap-1.5">
                                    <GeminiStarIcon className="h-3 w-3 shrink-0" />
                                    <span className="truncate text-[11.5px] font-medium">{opt.displayName}</span>
                                    <span className="shrink-0 rounded bg-white/[0.07] px-1 py-0.5 text-[8.5px] font-medium text-zinc-400">
                                      {opt.badge}
                                    </span>
                                    {ctx && (
                                      <span className="shrink-0 font-mono text-[8.5px] text-zinc-500">
                                        {ctx}
                                      </span>
                                    )}
                                  </div>
                                  {active && <Check className="h-3 w-3 shrink-0 text-[#98aee2]" />}
                                </button>
                              );
                            })}
                          </div>
                        ))
                      )}

                      {status?.ollamaConfigured && (
                        <div className="border-t border-white/[0.07] pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setProvider('ollama');
                              setInteractionId(null);
                              setModelMenuOpen(false);
                            }}
                            className={cn(
                              'flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[11.5px] transition',
                              provider === 'ollama'
                                ? 'bg-[#6c8cd5]/20 text-white'
                                : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-200',
                            )}
                          >
                            <span className="truncate">Ollama ({status.ollamaModel})</span>
                            {provider === 'ollama' && <Check className="h-3 w-3 text-[#98aee2]" />}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* 1-Click Autonomous OSINT Mission Presets */}
                <div className="mb-1.5 flex flex-wrap items-center gap-1 pb-0.5">
                  {(
                    [
                      ['Полный разбор', 'Проведи полное расследование всех ключевых карточек через bulk_investigate_board и веб-поиск, создай текстовые инфо-блоки с источниками, сгруппируй в кластеры, проставь цвета и уверенность, и красиво расставь доску каскадом.'],
                      ['SOCMINT', 'Пробей ники, почты, телефоны и персоны по всем соцсетям и базам утечек, поищи упоминания в интернете, добавь найденные связи и оформи веб-справки инфо-блоками на доске.'],
                      ['Крипто', 'Проведи крипто-расследование кошельков: проверь контракты/AML, протрассируй потоки на 2–3 хопа, отметь биржи и риски цветами, и выстрой потоки на графе.'],
                      ['Инфра', 'Проверь домены и IP (DNS, SSL, Wayback, Shodan, KEV, трекеры), найди скрытые связи через correlate_hidden_links, закрепи гео-карты и сгруппируй инфраструктуру.'],
                      ['Порядок', 'Наведи порядок на доске: очисти дубли и ошибки через cleanup_board, сгруппируй карточки в логические кластеры, проставь уверенность и расставь всё красиво каскадом.'],
                      ['Отчёт', 'Собери полный структурированный Executive Brief по всей доске (ключевые хабы, риски, связи, гипотезы) и запиши его в AI-журнал без дублей.'],
                    ] as const
                  ).map(([label, promptText]) => (
                    <button
                      key={label}
                      type="button"
                      disabled={sendMut.isPending || neitherConfigured || !selectedProviderConfigured}
                      onClick={() => submitMessage(promptText)}
                      className="shrink-0 rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:border-[#6c8cd5]/50 hover:bg-[#6c8cd5]/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6c8cd5] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <textarea
                  ref={inputRef}
                  rows={1}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      submitMessage();
                    }
                  }}
                  placeholder="Задайте вопрос о доске…"
                  aria-label="Сообщение ассистенту"
                  className="max-h-28 min-h-[34px] w-full resize-none bg-transparent px-1.5 py-1 text-xs leading-5 text-zinc-100 outline-none placeholder:text-zinc-500"
                />

                {/* Composer bottom toolbar: Attach + Antigravity-style Gemini model pill + Language + Send */}
                <div className="mt-1.5 flex items-center justify-between gap-1.5 border-t border-white/[0.06] pt-1.5">
                  <div className="flex min-w-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setPickerOpen((v) => !v);
                        setModelMenuOpen(false);
                      }}
                      title="Прикрепить карточку или кластер"
                      aria-label="Прикрепить карточку или кластер"
                      aria-expanded={pickerOpen}
                      className={cn(
                        'flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition',
                        pickerOpen ? 'bg-[#6c8cd5]/25 text-white' : 'text-zinc-400 hover:bg-white/[0.06] hover:text-white',
                      )}
                    >
                      <Paperclip className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const next = !modelMenuOpen;
                        setModelMenuOpen(next);
                        setPickerOpen(false);
                        if (next && status?.geminiConfigured && modelsQuery.data?.source !== 'live') {
                          void modelsQuery.refetch();
                        }
                      }}
                      title="Выбрать модель Gemini"
                      aria-expanded={modelMenuOpen}
                      className={cn(
                        'inline-flex h-7 min-w-0 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition',
                        modelMenuOpen
                          ? 'border-[#6c8cd5]/50 bg-[#252630] text-white'
                          : 'border-white/[0.08] bg-[#1e1f26] text-zinc-200 hover:border-white/[0.16] hover:bg-[#252630] hover:text-white',
                      )}
                    >
                      <GeminiStarIcon className="h-3.5 w-3.5 shrink-0" />
                      <span className="max-w-[160px] truncate">
                        {provider === 'gemini' ? activeModelOption.displayName : 'Ollama'}
                      </span>
                      <ChevronUp
                        className={cn(
                          'h-3 w-3 shrink-0 text-zinc-400 transition-transform duration-200',
                          modelMenuOpen && 'rotate-180',
                        )}
                      />
                    </button>

                    <GlassSelect compact value={language} onChange={(value) => setLanguage(value as 'ru' | 'uk' | 'en')} ariaLabel={language === 'en' ? 'Response language' : language === 'uk' ? 'Мова відповіді' : 'Язык ответа'} options={[{ value: 'ru', label: 'RU' }, { value: 'uk', label: 'UK' }, { value: 'en', label: 'EN' }]} />
                  </div>

                  {sendMut.isPending ? (
                    <button
                      type="button"
                      onClick={() => {
                        abortRef.current?.abort();
                        abortRef.current = null;
                        onBoardMutated?.();
                      }}
                      title="Остановить выполнение ИИ"
                      className="flex h-7 items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/20 px-2.5 text-[10.5px] font-semibold text-rose-200 transition hover:bg-rose-500/35 hover:text-white"
                    >
                      <X className="h-3 w-3" />
                      <span>Стоп</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!draft.trim() || !selectedProviderConfigured}
                      onClick={() => submitMessage()}
                      title={selectedProviderConfigured ? 'Отправить (Enter)' : 'Сначала настройте API-ключ выбранного провайдера'}
                      aria-label="Отправить сообщение"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#6c8cd5] text-white shadow-sm transition hover:bg-[#7d9ce0] active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6c8cd5] disabled:opacity-35"
                    >
                      <Send className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirmClearOpen}
        title="Очистить историю чата?"
        description="Вся переписка с AI-ассистентом для этого расследования будет удалена."
        confirmLabel="Очистить"
        onCancel={() => setConfirmClearOpen(false)}
        onConfirm={() => {
          abortRef.current?.abort();
          abortRef.current = null;
          onClearLiveProgress?.();
          setMessages([]);
          setInteractionId(null);
          setNotedMsgIds(new Set());
          setConfirmClearOpen(false);
          api.clearAiChatHistory(investigationId).catch(() => undefined);
          queryClient.setQueryData(['ai-chat', investigationId], {
            messages: [],
            interactionId: null,
            updatedAt: null,
          });
        }}
      />
    </aside>
  );
}
