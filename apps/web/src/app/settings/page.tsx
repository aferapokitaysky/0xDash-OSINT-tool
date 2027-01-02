'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Trash2,
  X,
} from 'lucide-react';
import { safeHttpUrl } from '@/lib/utils';
import { api, type AiModelOption, type Provider } from '@/lib/api';
import { useAuth } from '@/components/providers';
import { Button, GlassSelect, QueryError, Skeleton } from '@/components/ui/primitives';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { GeminiStarIcon } from '@/components/whiteboard/ai-analyst-modal';
import { SiteFavicon } from '@/components/whiteboard/site-favicon';
import {
  ENTITY_KIND_LABELS,
  getProviderBlockId,
  groupProvidersIntoBlocks,
  PROVIDER_BLOCKS,
  type ProviderBlockId,
} from '@/lib/provider-blocks';

type AccessFilter = 'all' | 'active' | 'free' | 'keys' | 'disabled';

const ACCESS_FILTER_LABELS: Record<AccessFilter, string> = {
  all: 'Все',
  active: 'Активные',
  free: 'Без ключа',
  keys: 'С API-ключом',
  disabled: 'Неактивные',
};

const ENTITY_FILTER_ORDER = [
  'EMAIL',
  'USERNAME',
  'PHONE',
  'DOMAIN',
  'IP',
  'CRYPTO_WALLET',
  'PERSON',
  'COMPANY',
  'URL',
  'ASN',
  'HASH',
  'SOCIAL_PROFILE',
];

const DEFAULT_GEMINI_MODELS: AiModelOption[] = [
  {
    id: 'gemini-2.5-flash',
    displayName: 'Gemini 2.5 Flash',
    description: 'Сбалансированное рассуждение и многошаговый OSINT',
    category: 'flash',
    badge: 'Recommended',
    inputTokenLimit: 1_048_576,
  },
  {
    id: 'gemini-2.5-pro',
    displayName: 'Gemini 2.5 Pro',
    description: 'Максимальная глубина анализа для сложных расследований',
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

function GoogleAiStudioIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect x="2" y="2" width="20" height="20" rx="5.5" fill="#1b2438" stroke="#4285F4" strokeOpacity="0.45" strokeWidth="1.2" />
      <path
        d="M12 5.2C12.45 8.8 14.4 10.75 18 11.2C14.4 11.65 12.45 13.6 12 17.2C11.55 13.6 9.6 11.65 6 11.2C9.6 10.75 11.55 8.8 12 5.2Z"
        fill="url(#ai-studio-spark)"
      />
      <circle cx="17.1" cy="16.9" r="1.4" fill="#34A853" />
      <defs>
        <linearGradient id="ai-studio-spark" x1="6" y1="5.2" x2="18" y2="17.2" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4285F4" />
          <stop offset="48%" stopColor="#9B72CB" />
          <stop offset="100%" stopColor="#D96570" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function extractHost(url?: string | null): string {
  const safe = safeHttpUrl(url);
  if (!safe) return '';
  try {
    return new URL(safe).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function SettingsPageContent() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const focusedProvider = searchParams.get('provider') || '';
  const { session } = useAuth();
  const isAdmin = session?.role === 'ADMIN';

  const providers = useQuery({ queryKey: ['providers'], queryFn: api.providers });
  const aiStatus = useQuery({ queryKey: ['ai-status'], queryFn: api.aiStatus });
  const aiModels = useQuery({ queryKey: ['ai-models'], queryFn: api.aiModels, staleTime: 5 * 60_000 });

  const [confirmClearAi, setConfirmClearAi] = useState(false);
  const [pendingDeleteProvider, setPendingDeleteProvider] = useState<{ name: string; displayName: string } | null>(null);

  // AI configuration state
  const [aiGeminiKey, setAiGeminiKey] = useState('');
  const [aiGeminiModel, setAiGeminiModel] = useState('');
  const [aiOllamaUrl, setAiOllamaUrl] = useState('');
  const [aiOllamaModel, setAiOllamaModel] = useState('');
  const [showAiKey, setShowAiKey] = useState(false);
  const [ollamaOpen, setOllamaOpen] = useState(false);
  const [probedModels, setProbedModels] = useState<AiModelOption[] | null>(null);
  const [probeSuccessCount, setProbeSuccessCount] = useState<number | null>(null);

  // Provider key & UI state
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [showKey, setShowKey] = useState<Record<string, boolean>>({});
  const [justSavedProvider, setJustSavedProvider] = useState<string | null>(null);

  // Faceted filters
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<AccessFilter>('all');
  const [blockFilter, setBlockFilter] = useState<'all' | ProviderBlockId>('all');
  const [entityFilter, setEntityFilter] = useState<string>('all');
  const [collapsedBlocks, setCollapsedBlocks] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const lastFocusedRef = useRef<string | null>(null);

  // Auto-dismiss success feedback cleanly after 5s
  useEffect(() => {
    if (!feedback || feedback.type !== 'ok') return;
    const t = setTimeout(() => setFeedback(null), 5_000);
    return () => clearTimeout(t);
  }, [feedback]);

  // Expand Ollama section automatically if it's already configured
  useEffect(() => {
    if (aiStatus.data?.ollamaConfigured) {
      setOllamaOpen(true);
    }
  }, [aiStatus.data?.ollamaConfigured]);

  // Scroll to deep-linked provider (?provider=...)
  useEffect(() => {
    if (!focusedProvider || !providers.data) return;
    if (lastFocusedRef.current === focusedProvider) return;
    lastFocusedRef.current = focusedProvider;
    setFilterTab('all');
    setBlockFilter('all');
    setEntityFilter('all');
    setSearch('');
    setCollapsedBlocks({});
    const timer = setTimeout(() => {
      const el = document.getElementById(`provider-card-${focusedProvider}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 160);
    return () => clearTimeout(timer);
  }, [focusedProvider, providers.data]);

  // Auto-expand blocks when user narrows results via search or filters so results are never hidden
  const hasActiveFilters =
    filterTab !== 'all' || blockFilter !== 'all' || entityFilter !== 'all' || search.trim().length > 0;

  useEffect(() => {
    if (hasActiveFilters) {
      setCollapsedBlocks({});
    }
  }, [hasActiveFilters, search, filterTab, blockFilter, entityFilter]);

  const probeModelsMut = useMutation({
    mutationFn: (key: string) => api.probeAiModels(key),
    onSuccess: (res) => {
      setProbedModels(res.models);
      setProbeSuccessCount(res.models.length);
      if (res.models.length > 0 && !aiGeminiModel) {
        const preferred =
          res.models.find((m) => m.id === 'gemini-2.5-flash') ??
          res.models.find((m) => m.category === 'flash') ??
          res.models[0];
        if (preferred) setAiGeminiModel(preferred.id);
      }
      setFeedback({
        type: 'ok',
        text: `Ключ Gemini подтверждён — доступно моделей: ${res.models.length}. Нажмите «Сохранить настройки AI».`,
      });
    },
    onError: (err) => {
      setProbeSuccessCount(null);
      setFeedback({ type: 'err', text: `Проверка ключа не удалась: ${(err as Error).message}` });
    },
  });

  const saveAiConfigMut = useMutation({
    mutationFn: () =>
      api.setAiConfig({
        ...(aiGeminiKey.trim() ? { geminiApiKey: aiGeminiKey.trim() } : {}),
        ...(aiGeminiModel.trim() ? { geminiModel: aiGeminiModel.trim() } : {}),
        ...(aiOllamaUrl.trim() ? { ollamaUrl: aiOllamaUrl.trim() } : {}),
        ...(aiOllamaModel.trim() ? { ollamaModel: aiOllamaModel.trim() } : {}),
      }),
    onSuccess: (res) => {
      setAiGeminiKey('');
      setProbeSuccessCount(null);
      setProbedModels(null);
      setFeedback({
        type: 'ok',
        text:
          res.geminiConfigured || res.ollamaConfigured
            ? `AI-агент активирован (${res.geminiConfigured ? res.geminiModel : res.ollamaModel}) и сохранён`
            : 'Настройки AI сохранены',
      });
      queryClient.invalidateQueries({ queryKey: ['ai-status'] });
      queryClient.invalidateQueries({ queryKey: ['ai-models'] });
    },
    onError: (err) => {
      setFeedback({ type: 'err', text: `Не удалось сохранить настройки AI: ${(err as Error).message}` });
    },
  });

  const clearAiConfigMut = useMutation({
    mutationFn: () => api.clearAiConfig(),
    onSuccess: () => {
      setAiGeminiKey('');
      setAiGeminiModel('');
      setAiOllamaUrl('');
      setAiOllamaModel('');
      setProbedModels(null);
      setProbeSuccessCount(null);
      setFeedback({ type: 'ok', text: 'Настройки AI сброшены к значениям по умолчанию' });
      queryClient.invalidateQueries({ queryKey: ['ai-status'] });
      queryClient.invalidateQueries({ queryKey: ['ai-models'] });
    },
    onError: (err) => {
      setFeedback({ type: 'err', text: `Ошибка сброса AI: ${(err as Error).message}` });
    },
  });

  const saveKeyMut = useMutation({
    mutationFn: ({ name, apiKey }: { name: string; apiKey: string }) => api.setProviderKey(name, apiKey),
    onSuccess: (res, vars) => {
      setDrafts((p) => ({ ...p, [vars.name]: '' }));
      setJustSavedProvider(vars.name);
      setTimeout(() => setJustSavedProvider((cur) => (cur === vars.name ? null : cur)), 2500);
      setFeedback({ type: 'ok', text: `Ключ для «${res.name}» сохранён и активирован` });
      queryClient.invalidateQueries({ queryKey: ['providers'] });
    },
    onError: (err) => {
      setFeedback({ type: 'err', text: `Ошибка сохранения ключа: ${(err as Error).message}` });
    },
  });

  const deleteKeyMut = useMutation({
    mutationFn: (name: string) => api.deleteProviderKey(name),
    onSuccess: (res) => {
      setFeedback({ type: 'ok', text: `Ключ для «${res.name}» удалён` });
      queryClient.invalidateQueries({ queryKey: ['providers'] });
    },
    onError: (err) => {
      setFeedback({ type: 'err', text: `Ошибка удаления ключа: ${(err as Error).message}` });
    },
  });

  const list = useMemo(() => providers.data ?? [], [providers.data]);

  const acceptsKey = useCallback(
    (p: Provider) => Boolean(p.supportsApiKey || p.requiresApiKey || p.name === 'shodan'),
    [],
  );

  // Full bilingual search: matches provider name, displayName, description, category title, raw enum AND Russian entity labels
  const matchesSearch = useCallback(
    (p: Provider) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      const blockMeta = PROVIDER_BLOCKS[getProviderBlockId(p.name)];
      const haystacks = [
        p.displayName,
        p.name,
        p.description ?? '',
        p.freeTier ?? '',
        blockMeta.title,
        blockMeta.shortTitle,
        ...p.supports,
        ...p.supports.map((s) => ENTITY_KIND_LABELS[s] ?? ''),
      ];
      return haystacks.some((h) => h.toLowerCase().includes(q));
    },
    [search],
  );

  const matchesAccess = useCallback(
    (p: Provider, tab: AccessFilter) => {
      if (tab === 'active') return p.enabled;
      if (tab === 'disabled') return !p.enabled;
      if (tab === 'keys') return acceptsKey(p);
      if (tab === 'free') return !p.requiresApiKey;
      return true;
    },
    [acceptsKey],
  );

  const matchesEntity = useCallback(
    (p: Provider, kind: string) => kind === 'all' || p.supports.some((s) => s === kind),
    [],
  );

  const matchesBlock = useCallback(
    (p: Provider, blk: 'all' | ProviderBlockId) => blk === 'all' || getProviderBlockId(p.name) === blk,
    [],
  );

  // Global summary metrics
  const metrics = useMemo(() => {
    const active = list.filter((p) => p.enabled).length;
    const free = list.filter((p) => !p.requiresApiKey).length;
    const keyCapable = list.filter(acceptsKey);
    const keysConfigured = keyCapable.filter((p) => Boolean(p.maskedKey)).length;
    return { total: list.length, active, free, keyCapableCount: keyCapable.length, keysConfigured };
  }, [list, acceptsKey]);

  // Faceted counts: each filter group's counts reflect all OTHER active filters
  const accessCounts = useMemo(() => {
    const base = list.filter((p) => matchesSearch(p) && matchesBlock(p, blockFilter) && matchesEntity(p, entityFilter));
    return {
      all: base.length,
      active: base.filter((p) => p.enabled).length,
      free: base.filter((p) => !p.requiresApiKey).length,
      keys: base.filter(acceptsKey).length,
      disabled: base.filter((p) => !p.enabled).length,
    };
  }, [list, matchesSearch, matchesBlock, blockFilter, matchesEntity, entityFilter, acceptsKey]);

  const blockCounts = useMemo(() => {
    const base = list.filter((p) => matchesSearch(p) && matchesAccess(p, filterTab) && matchesEntity(p, entityFilter));
    const map = new Map<ProviderBlockId, number>();
    for (const p of base) {
      const id = getProviderBlockId(p.name);
      map.set(id, (map.get(id) ?? 0) + 1);
    }
    return { total: base.length, map };
  }, [list, matchesSearch, matchesAccess, filterTab, matchesEntity, entityFilter]);

  const entityCounts = useMemo(() => {
    const base = list.filter((p) => matchesSearch(p) && matchesAccess(p, filterTab) && matchesBlock(p, blockFilter));
    const map = new Map<string, number>();
    for (const p of base) {
      for (const s of p.supports) {
        map.set(s, (map.get(s) ?? 0) + 1);
      }
    }
    const availableKinds = ENTITY_FILTER_ORDER.filter((k) =>
      list.some((p) => p.supports.some((s) => s === k)),
    );
    return { total: base.length, map, availableKinds };
  }, [list, matchesSearch, matchesAccess, filterTab, matchesBlock, blockFilter]);

  const groupedBlocks = useMemo(() => {
    const filtered = list.filter(
      (p) =>
        matchesSearch(p) &&
        matchesAccess(p, filterTab) &&
        matchesBlock(p, blockFilter) &&
        matchesEntity(p, entityFilter),
    );
    return groupProvidersIntoBlocks(filtered);
  }, [list, matchesSearch, matchesAccess, filterTab, matchesBlock, blockFilter, matchesEntity, entityFilter]);

  const totalShown = useMemo(
    () => groupedBlocks.reduce((acc, b) => acc + b.providers.length, 0),
    [groupedBlocks],
  );

  const allCollapsed =
    groupedBlocks.length > 0 && groupedBlocks.every((b) => Boolean(collapsedBlocks[b.meta.id]));

  // Available Gemini model list for GlassSelect
  const modelOptions = useMemo(() => {
    const raw = probedModels?.length
      ? probedModels
      : aiModels.data?.models?.length
        ? aiModels.data.models
        : DEFAULT_GEMINI_MODELS;
    const currentConfigured = aiStatus.data?.geminiModel?.trim();
    const seen = new Set<string>();
    const items: Array<{ value: string; label: string }> = [];
    for (const m of raw) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      items.push({
        value: m.id,
        label: m.badge ? `${m.displayName} (${m.badge})` : m.displayName,
      });
    }
    if (currentConfigured && !seen.has(currentConfigured)) {
      items.unshift({ value: currentConfigured, label: currentConfigured });
    }
    return items;
  }, [probedModels, aiModels.data, aiStatus.data?.geminiModel]);

  const activeGeminiModelValue = aiGeminiModel || aiStatus.data?.geminiModel || 'gemini-2.5-flash';
  const hasAiDraftChanges = Boolean(
    aiGeminiKey.trim() ||
      (aiGeminiModel.trim() && aiGeminiModel.trim() !== (aiStatus.data?.geminiModel ?? '')) ||
      aiOllamaUrl.trim() ||
      aiOllamaModel.trim(),
  );

  function resetAllFilters() {
    setFilterTab('all');
    setBlockFilter('all');
    setEntityFilter('all');
    setSearch('');
  }

  function toggleCollapseAll() {
    if (allCollapsed) {
      setCollapsedBlocks({});
    } else {
      const next: Record<string, boolean> = {};
      for (const b of groupedBlocks) next[b.meta.id] = true;
      setCollapsedBlocks(next);
    }
  }

  return (
    <div className="mx-auto max-w-6xl animate-fade-up space-y-6 pb-14">
      {/* Page Header */}
      <header className="space-y-4 border-b border-white/[0.08] pb-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Link
              href="/investigations"
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-400 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c8cd5] rounded"
            >
              <ArrowLeft className="h-3 w-3" /> К рабочим доскам
            </Link>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Провайдеры и AI-интеграции
            </h1>
            <p className="mt-1 max-w-2xl text-xs leading-5 text-zinc-400">
              Управляйте ключами OSINT-источников и моделью Google Gemini. Изменения применяются сразу.
            </p>
          </div>
        </div>

        {/* Interactive KPI Strip */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => setFilterTab(filterTab === 'active' ? 'all' : 'active')}
            className={`group rounded-xl border px-3.5 py-2.5 text-left transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c8cd5] ${
              filterTab === 'active'
                ? 'border-emerald-500/40 bg-emerald-500/[0.08]'
                : 'border-white/[0.07] bg-[#18181b] hover:border-white/[0.15]'
            }`}
          >
            <div className="text-[10.5px] font-medium text-zinc-400">Активные источники</div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="font-mono text-lg font-semibold text-white">{metrics.active}</span>
              <span className="font-mono text-xs text-zinc-500">/ {metrics.total}</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setFilterTab(filterTab === 'free' ? 'all' : 'free')}
            className={`group rounded-xl border px-3.5 py-2.5 text-left transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c8cd5] ${
              filterTab === 'free'
                ? 'border-[#6c8cd5]/45 bg-[#6c8cd5]/[0.10]'
                : 'border-white/[0.07] bg-[#18181b] hover:border-white/[0.15]'
            }`}
          >
            <div className="text-[10.5px] font-medium text-zinc-400">Работают без ключа</div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="font-mono text-lg font-semibold text-white">{metrics.free}</span>
              <span className="text-[10.5px] text-zinc-500">бесплатно</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setFilterTab(filterTab === 'keys' ? 'all' : 'keys')}
            className={`group rounded-xl border px-3.5 py-2.5 text-left transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c8cd5] ${
              filterTab === 'keys'
                ? 'border-amber-500/40 bg-amber-500/[0.08]'
                : 'border-white/[0.07] bg-[#18181b] hover:border-white/[0.15]'
            }`}
          >
            <div className="text-[10.5px] font-medium text-zinc-400">API-ключи провайдеров</div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="font-mono text-lg font-semibold text-white">{metrics.keysConfigured}</span>
              <span className="font-mono text-xs text-zinc-500">/ {metrics.keyCapableCount}</span>
            </div>
          </button>

          <a
            href="#ai-settings-section"
            className="rounded-xl border border-white/[0.07] bg-[#18181b] px-3.5 py-2.5 text-left transition duration-150 hover:border-white/[0.15] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c8cd5]"
          >
            <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-zinc-400">
              <GeminiStarIcon className="h-3.5 w-3.5 shrink-0" />
              <span>AI-агент</span>
            </div>
            <div className="mt-1 flex items-center gap-1.5">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  aiStatus.data?.geminiConfigured || aiStatus.data?.ollamaConfigured
                    ? 'bg-emerald-400'
                    : 'bg-zinc-600'
                }`}
              />
              <span className="truncate font-mono text-xs font-medium text-white">
                {aiStatus.data?.geminiConfigured
                  ? aiStatus.data.geminiModel
                  : aiStatus.data?.ollamaConfigured
                    ? `Ollama · ${aiStatus.data.ollamaModel}`
                    : 'Не подключён'}
              </span>
            </div>
          </a>
        </div>
      </header>

      {/* Live Feedback Banner */}
      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          aria-live="polite"
          className={`animate-scale-up flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs ${
            feedback.type === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'ok' && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
            <span>{feedback.text}</span>
          </span>
          <button
            type="button"
            aria-label="Закрыть уведомление"
            onClick={() => setFeedback(null)}
            className="rounded p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* AI Assistant Configuration (Google Gemini + optional Ollama) */}
      <section
        id="ai-settings-section"
        aria-labelledby="ai-section-title"
        className="rounded-xl border border-white/[0.08] bg-[#18181b] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.1] bg-[#121215]">
              <GeminiStarIcon className="h-6 w-6" />
            </div>
            <div>
              <h2 id="ai-section-title" className="text-sm font-semibold text-white">
                Google Gemini — AI-аналитик 0xDash
              </h2>
              <p className="mt-0.5 text-[11.5px] text-zinc-400">
                43 инструмента на доске: OSINT-проверки, крипто-трассировка, алерты, кластеры и сводки. Платформа работает и без ключа.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] ${
                aiStatus.data?.geminiConfigured
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-white/[0.08] bg-[#141416] text-zinc-400'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  aiStatus.data?.geminiConfigured ? 'bg-emerald-400' : 'bg-zinc-600'
                }`}
              />
              {aiStatus.data?.geminiConfigured ? `Gemini · ${aiStatus.data.geminiModel}` : 'Gemini не задан'}
            </span>
            {aiStatus.data?.ollamaConfigured && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 font-mono text-[11px] text-sky-300">
                <Server className="h-3 w-3" />
                Ollama · {aiStatus.data.ollamaModel}
              </span>
            )}
          </div>
        </div>

        {isAdmin ? (
          <div className="space-y-4">
            <div className="grid gap-3.5 md:grid-cols-12">
              {/* Gemini Key Input + Probe */}
              <div className="md:col-span-7">
                <label htmlFor="gemini-api-key-input" className="field-label mb-1.5 block">
                  Gemini API Key
                  {aiStatus.data?.maskedGeminiKey && (
                    <span className="ml-2 font-mono text-zinc-300">
                      ({aiStatus.data.maskedGeminiKey})
                    </span>
                  )}
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      id="gemini-api-key-input"
                      type={showAiKey ? 'text' : 'password'}
                      value={aiGeminiKey}
                      onChange={(e) => {
                        setAiGeminiKey(e.target.value);
                        setProbeSuccessCount(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && hasAiDraftChanges && !saveAiConfigMut.isPending) {
                          saveAiConfigMut.mutate();
                        }
                      }}
                      placeholder={aiStatus.data?.maskedGeminiKey ? 'Вставьте новый ключ для замены…' : 'AIzaSy…'}
                      autoComplete="off"
                      className="field py-2 pr-9 font-mono text-xs"
                    />
                    <button
                      type="button"
                      aria-label={showAiKey ? 'Скрыть ключ Gemini' : 'Показать ключ Gemini'}
                      onClick={() => setShowAiKey((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-500 transition hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c8cd5]"
                    >
                      {showAiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={aiGeminiKey.trim().length < 10 || probeModelsMut.isPending}
                    onClick={() => probeModelsMut.mutate(aiGeminiKey.trim())}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#141416] px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-white/20 hover:bg-[#222228] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {probeModelsMut.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : probeSuccessCount !== null ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    <span>{probeSuccessCount !== null ? `${probeSuccessCount} мод.` : 'Проверить'}</span>
                  </button>
                </div>
              </div>

              {/* Gemini Model Selector */}
              <div className="md:col-span-5">
                <label className="field-label mb-1.5 block">
                  Модель по умолчанию
                  {aiModels.data?.source === 'live' && (
                    <span className="ml-2 font-mono text-[10px] text-emerald-400">live</span>
                  )}
                </label>
                <GlassSelect
                  value={activeGeminiModelValue}
                  ariaLabel="Выбор модели Google Gemini"
                  onChange={(val) => setAiGeminiModel(val)}
                  options={modelOptions}
                />
              </div>
            </div>

            {/* Optional Local Ollama Disclosure (smooth accordion) */}
            <div className="rounded-xl border border-white/[0.06] bg-[#141416]">
              <button
                type="button"
                aria-expanded={ollamaOpen}
                aria-controls="ollama-config-panel"
                onClick={() => setOllamaOpen((v) => !v)}
                className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs text-zinc-300 transition hover:text-white"
              >
                <span className="flex items-center gap-2">
                  <Server className="h-3.5 w-3.5 text-zinc-500" />
                  <span className="font-medium">Локальная Ollama (резерв, опционально)</span>
                  {aiStatus.data?.ollamaUrlConfigured && (
                    <span className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                      {aiStatus.data.ollamaUrlConfigured}
                    </span>
                  )}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-zinc-500 transition-transform duration-200 ${
                    ollamaOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              <div id="ollama-config-panel" className={`settings-accordion ${ollamaOpen ? 'is-open' : ''}`}>
                <div>
                  <div className="grid gap-3 border-t border-white/[0.06] p-3.5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="ollama-url-input" className="field-label mb-1 block">
                        Ollama URL
                      </label>
                      <input
                        id="ollama-url-input"
                        type="text"
                        value={aiOllamaUrl}
                        onChange={(e) => setAiOllamaUrl(e.target.value)}
                        placeholder={aiStatus.data?.ollamaUrlConfigured || 'http://localhost:11434'}
                        className="field py-1.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="ollama-model-input" className="field-label mb-1 block">
                        Модель Ollama
                      </label>
                      <input
                        id="ollama-model-input"
                        type="text"
                        value={aiOllamaModel}
                        onChange={(e) => setAiOllamaModel(e.target.value)}
                        placeholder={aiStatus.data?.ollamaModel || 'llama3.1:8b'}
                        className="field py-1.5 font-mono text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* AI Save / Reset / AI Studio Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  loading={saveAiConfigMut.isPending}
                  disabled={!hasAiDraftChanges}
                  onClick={() => saveAiConfigMut.mutate()}
                >
                  <KeyRound className="h-3.5 w-3.5" /> Сохранить настройки AI
                </Button>
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg border border-white/[0.12] bg-[#141416] px-3 py-2 text-xs font-medium text-zinc-100 transition duration-150 hover:border-[#6c8cd5]/55 hover:bg-[#1e1f26] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c8cd5]"
                >
                  <GoogleAiStudioIcon className="h-4 w-4 shrink-0" />
                  <span>Получить ключ в Google AI Studio</span>
                  <ExternalLink className="h-3 w-3 text-zinc-400" />
                </a>
                {(aiStatus.data?.geminiKeySource === 'ui' || aiStatus.data?.ollamaSource === 'ui') && (
                  <Button
                    variant="ghost"
                    loading={clearAiConfigMut.isPending}
                    onClick={() => setConfirmClearAi(true)}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Сбросить ключ
                  </Button>
                )}
              </div>
              <span className="text-[11px] text-zinc-500">
                Модель можно менять прямо в чате AI-ассистента на доске
              </span>
            </div>
          </div>
        ) : (
          <p className="rounded-lg border border-white/[0.06] bg-[#141416] px-3.5 py-2.5 text-xs text-zinc-400">
            Настройка ключа Google Gemini и локальной Ollama доступна только администратору (<b className="text-zinc-200">ADMIN</b>).
          </p>
        )}
      </section>

      {/* OSINT Provider Catalog */}
      <section aria-labelledby="catalog-title" className="space-y-4">
        {/* Sticky Filter Toolbar */}
        <div className="sticky top-2 z-20 rounded-xl border border-white/[0.09] bg-[#18181b]/95 p-4 backdrop-blur-md shadow-[0_12px_28px_-14px_rgba(0,0,0,0.85)] space-y-3">
          {/* Row 1: Title + Access Tabs */}
          <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-2.5">
              <h2 id="catalog-title" className="text-sm font-semibold text-white">
                Каталог OSINT-провайдеров
              </h2>
              <span className="rounded-md border border-white/[0.08] bg-[#141416] px-2 py-0.5 font-mono text-[11px] text-zinc-300">
                {totalShown} из {list.length}
              </span>
            </div>

            <div
              role="tablist"
              aria-label="Фильтр провайдеров по статусу"
              className="flex flex-wrap items-center gap-1 rounded-lg border border-white/[0.06] bg-[#121215] p-1"
            >
              {(
                [
                  ['all', accessCounts.all],
                  ['active', accessCounts.active],
                  ['free', accessCounts.free],
                  ['keys', accessCounts.keys],
                  ['disabled', accessCounts.disabled],
                ] as const
              ).map(([tab, count]) => {
                const active = filterTab === tab;
                return (
                  <button
                    key={tab}
                    role="tab"
                    aria-selected={active}
                    type="button"
                    onClick={() => setFilterTab(tab)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11.5px] font-medium transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c8cd5] ${
                      active
                        ? 'bg-[#6c8cd5] text-white shadow-sm'
                        : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
                    }`}
                  >
                    <span>{ACCESS_FILTER_LABELS[tab]}</span>
                    <span
                      className={`font-mono text-[10px] ${
                        active ? 'text-white/85' : 'text-zinc-500'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Row 2: Search + Entity Filter + Collapse All */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && search) {
                    e.stopPropagation();
                    setSearch('');
                  }
                }}
                aria-label="Поиск провайдеров"
                placeholder="Поиск: Shodan, Telegram, кошелёк, утечки, телефон, домен…"
                className="w-full rounded-lg border border-white/[0.09] bg-[#121215] py-2 pl-9 pr-8 text-xs text-zinc-100 outline-none transition placeholder:text-zinc-500 hover:border-white/[0.16] focus:border-[#6c8cd5]"
              />
              {search && (
                <button
                  type="button"
                  aria-label="Очистить поиск"
                  onClick={() => {
                    setSearch('');
                    searchInputRef.current?.focus();
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="w-full sm:w-56">
              <GlassSelect
                value={entityFilter}
                ariaLabel="Фильтр провайдеров по типу сущности"
                onChange={setEntityFilter}
                options={[
                  { value: 'all', label: `Все типы сущностей (${entityCounts.total})` },
                  ...entityCounts.availableKinds.map((kind) => ({
                    value: kind,
                    label: `${ENTITY_KIND_LABELS[kind] ?? kind} (${entityCounts.map.get(kind) ?? 0})`,
                  })),
                ]}
                compact
              />
            </div>

            {groupedBlocks.length > 1 && (
              <button
                type="button"
                onClick={toggleCollapseAll}
                className="shrink-0 rounded-lg border border-white/[0.08] bg-[#121215] px-3 py-2 text-[11.5px] font-medium text-zinc-300 transition hover:border-white/[0.16] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c8cd5]"
              >
                {allCollapsed ? 'Развернуть все' : 'Свернуть все'}
              </button>
            )}
          </div>

          {/* Row 3: Category Block Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setBlockFilter('all')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c8cd5] ${
                blockFilter === 'all'
                  ? 'border-[#6c8cd5]/50 bg-[#6c8cd5]/20 text-white'
                  : 'border-white/[0.07] bg-[#121215] text-zinc-400 hover:border-white/[0.14] hover:text-zinc-200'
              }`}
            >
              <span>Все категории</span>
              <span className="font-mono text-[10px] opacity-75">{blockCounts.total}</span>
            </button>
            {Object.values(PROVIDER_BLOCKS)
              .sort((a, b) => a.order - b.order)
              .map((meta) => {
                const count = blockCounts.map.get(meta.id) ?? 0;
                const active = blockFilter === meta.id;
                return (
                  <button
                    key={meta.id}
                    type="button"
                    onClick={() => setBlockFilter(active ? 'all' : meta.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6c8cd5] ${
                      active
                        ? 'border-white/30 bg-white/[0.12] text-white'
                        : count === 0
                          ? 'border-white/[0.05] bg-[#121215]/60 text-zinc-500 opacity-45 hover:opacity-80'
                          : 'border-white/[0.07] bg-[#121215] text-zinc-300 hover:border-white/[0.16] hover:text-white'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                    <span>{meta.shortTitle}</span>
                    <span className="font-mono text-[10px] text-zinc-500">{count}</span>
                  </button>
                );
              })}
          </div>

          {/* Row 4: Active Filter Summary Chips */}
          {hasActiveFilters && (
            <div className="animate-fade-in flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2.5 text-[11px]">
              <span className="text-zinc-500">Активные фильтры:</span>
              {filterTab !== 'all' && (
                <button
                  type="button"
                  onClick={() => setFilterTab('all')}
                  className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.05] px-2 py-0.5 text-zinc-200 transition hover:border-white/20 hover:bg-white/[0.09]"
                >
                  <span>Статус: {ACCESS_FILTER_LABELS[filterTab]}</span>
                  <X className="h-3 w-3 text-zinc-400" />
                </button>
              )}
              {blockFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setBlockFilter('all')}
                  className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.05] px-2 py-0.5 text-zinc-200 transition hover:border-white/20 hover:bg-white/[0.09]"
                >
                  <span>Категория: {PROVIDER_BLOCKS[blockFilter].shortTitle}</span>
                  <X className="h-3 w-3 text-zinc-400" />
                </button>
              )}
              {entityFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setEntityFilter('all')}
                  className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.05] px-2 py-0.5 text-zinc-200 transition hover:border-white/20 hover:bg-white/[0.09]"
                >
                  <span>Тип: {ENTITY_KIND_LABELS[entityFilter] ?? entityFilter}</span>
                  <X className="h-3 w-3 text-zinc-400" />
                </button>
              )}
              {search.trim() && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-white/[0.05] px-2 py-0.5 text-zinc-200 transition hover:border-white/20 hover:bg-white/[0.09]"
                >
                  <span>Поиск: «{search.trim()}»</span>
                  <X className="h-3 w-3 text-zinc-400" />
                </button>
              )}
              <button
                type="button"
                onClick={resetAllFilters}
                className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium text-rose-300 transition hover:bg-rose-500/15 hover:text-rose-200"
              >
                <RotateCcw className="h-3 w-3" /> Сбросить все
              </button>
            </div>
          )}
        </div>

        {/* Loading / Error / Empty States */}
        {providers.isLoading && (
          <div className="space-y-3">
            {[1, 2, 3, 4].map((x) => (
              <Skeleton key={x} className="h-20 rounded-xl" />
            ))}
          </div>
        )}
        {providers.isError && <QueryError error={providers.error} />}

        {providers.data && groupedBlocks.length === 0 && (
          <div className="animate-fade-in rounded-xl border border-white/[0.08] bg-[#18181b] p-8 text-center space-y-3">
            <p className="text-sm font-medium text-zinc-200">Подходящих провайдеров не найдено</p>
            <p className="text-xs text-zinc-500">
              Попробуйте изменить запрос или снять часть активных фильтров.
            </p>
            {hasActiveFilters && (
              <Button variant="primary" onClick={resetAllFilters}>
                <RotateCcw className="h-3.5 w-3.5" /> Сбросить все фильтры
              </Button>
            )}
          </div>
        )}

        {/* Grouped Provider Category Cards */}
        {providers.data && groupedBlocks.length > 0 && (
          <div className="space-y-3.5">
            {groupedBlocks.map((block) => {
              const isCollapsed = Boolean(collapsedBlocks[block.meta.id]);
              const panelId = `provider-block-${block.meta.id}`;
              return (
                <div
                  key={block.meta.id}
                  style={{ borderLeftColor: block.meta.accent }}
                  className="overflow-hidden rounded-xl border border-l-[3px] border-white/[0.08] bg-[#18181b] transition-colors hover:border-white/[0.12]"
                >
                  <button
                    type="button"
                    aria-expanded={!isCollapsed}
                    aria-controls={panelId}
                    onClick={() =>
                      setCollapsedBlocks((prev) => ({
                        ...prev,
                        [block.meta.id]: !prev[block.meta.id],
                      }))
                    }
                    className="flex w-full items-center justify-between gap-3 bg-white/[0.015] px-4 py-3.5 text-left transition hover:bg-white/[0.035] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#6c8cd5]"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${block.meta.dotClass}`} />
                        <h3 className="text-[13px] font-semibold text-white">{block.meta.title}</h3>
                        <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10.5px] text-zinc-300">
                          {block.enabledCount}/{block.providers.length} активны
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11.5px] text-zinc-400">{block.meta.description}</p>
                    </div>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-zinc-500 transition-transform duration-200 ${
                        isCollapsed ? '-rotate-90' : ''
                      }`}
                    />
                  </button>

                  <div id={panelId} className={`settings-accordion ${!isCollapsed ? 'is-open' : ''}`}>
                    <div>
                      <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
                        {block.providers.map((provider: Provider) => {
                          const draft = drafts[provider.name] ?? '';
                          const visible = Boolean(showKey[provider.name]);
                          const isHighlighted = focusedProvider === provider.name;
                          const canKey = acceptsKey(provider);
                          const host = extractHost(provider.homepage);
                          const safeHome = safeHttpUrl(provider.homepage);
                          const isSavingThis =
                            saveKeyMut.isPending && saveKeyMut.variables?.name === provider.name;
                          const isJustSaved = justSavedProvider === provider.name;

                          const statusBadge = provider.enabled
                            ? { label: 'Активен', dot: 'bg-emerald-400', cls: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300' }
                            : canKey
                              ? { label: 'Нужен ключ', dot: 'bg-amber-400', cls: 'border-amber-500/25 bg-amber-500/10 text-amber-200' }
                              : { label: 'Не установлен', dot: 'bg-zinc-500', cls: 'border-white/[0.08] bg-white/[0.04] text-zinc-400' };

                          return (
                            <article
                              id={`provider-card-${provider.name}`}
                              key={provider.name}
                              className={`px-4 py-3.5 transition-colors duration-150 hover:bg-white/[0.015] ${
                                isHighlighted ? 'bg-[#6c8cd5]/10 ring-1 ring-inset ring-[#6c8cd5]/45' : ''
                              }`}
                            >
                              <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                                <div className="flex min-w-0 flex-1 items-start gap-3">
                                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#121215]">
                                    <SiteFavicon
                                      hostname={host}
                                      size={16}
                                      fallback={<Globe className="h-3.5 w-3.5 text-zinc-500" />}
                                    />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                      <p className="text-[13.5px] font-medium text-white">{provider.displayName}</p>
                                      <code className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                                        {provider.name}
                                      </code>
                                      {safeHome && (
                                        <a
                                          href={safeHome}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          title="Открыть сайт провайдера"
                                          className="inline-flex items-center gap-1 text-[11px] text-[#98aee2] transition hover:text-white hover:underline"
                                        >
                                          <span>Сайт</span>
                                          <ExternalLink className="h-3 w-3" />
                                        </a>
                                      )}
                                    </div>
                                    {provider.description && (
                                      <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                                        {provider.description}
                                      </p>
                                    )}
                                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                      {provider.supports.map((kind) => {
                                        const isActiveKind = entityFilter === kind;
                                        return (
                                          <button
                                            key={kind}
                                            type="button"
                                            title={`Фильтровать по типу: ${ENTITY_KIND_LABELS[kind] ?? kind}`}
                                            onClick={() => setEntityFilter(isActiveKind ? 'all' : kind)}
                                            className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] transition ${
                                              isActiveKind
                                                ? 'border-[#6c8cd5]/50 bg-[#6c8cd5]/20 text-white'
                                                : 'border-white/[0.07] bg-[#121215] text-zinc-400 hover:border-white/[0.16] hover:text-zinc-200'
                                            }`}
                                          >
                                            {ENTITY_KIND_LABELS[kind] ?? kind}
                                          </button>
                                        );
                                      })}
                                      {provider.freeTier && (
                                        <span className="ml-1 text-[10.5px] text-zinc-500">
                                          · {provider.freeTier}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex shrink-0 items-center gap-2 pl-10 md:pl-0">
                                  <span
                                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[10.5px] font-medium ${statusBadge.cls}`}
                                  >
                                    <span className={`h-1.5 w-1.5 rounded-full ${statusBadge.dot}`} />
                                    {statusBadge.label}
                                  </span>
                                </div>
                              </div>

                              {/* API Key Panel */}
                              {canKey && (
                                <div className="mt-3 ml-0 rounded-xl border border-white/[0.07] bg-[#121215] p-3 md:ml-10">
                                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
                                    <span className="flex items-center gap-1.5">
                                      <KeyRound className="h-3.5 w-3.5 text-[#98aee2]" />
                                      {provider.maskedKey ? (
                                        <span>
                                          Ключ подключён:{' '}
                                          <code className="font-mono text-zinc-200">{provider.maskedKey}</code>
                                        </span>
                                      ) : (
                                        <span>API-ключ не задан — вставьте ключ для активации</span>
                                      )}
                                    </span>
                                    {isAdmin && provider.keySource === 'ui' && (
                                      <button
                                        type="button"
                                        disabled={deleteKeyMut.isPending}
                                        onClick={() =>
                                          setPendingDeleteProvider({
                                            name: provider.name,
                                            displayName: provider.displayName,
                                          })
                                        }
                                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-rose-400 transition hover:bg-rose-500/10 hover:text-rose-300"
                                      >
                                        <Trash2 className="h-3 w-3" /> Удалить ключ
                                      </button>
                                    )}
                                  </div>

                                  {isAdmin ? (
                                    <div className="flex items-center gap-2">
                                      <div className="flex flex-1 items-center rounded-lg border border-white/[0.08] bg-[#18181b] px-2.5 transition focus-within:border-[#6c8cd5]">
                                        <input
                                          id={`provider-key-${provider.name}`}
                                          aria-label={`API-ключ для ${provider.displayName}`}
                                          type={visible ? 'text' : 'password'}
                                          value={draft}
                                          onChange={(e) =>
                                            setDrafts((p) => ({ ...p, [provider.name]: e.target.value }))
                                          }
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter' && draft.trim() && !saveKeyMut.isPending) {
                                              saveKeyMut.mutate({ name: provider.name, apiKey: draft.trim() });
                                            }
                                          }}
                                          placeholder={provider.maskedKey ? 'Заменить API-ключ…' : 'Вставьте API-ключ…'}
                                          autoComplete="off"
                                          className="w-full bg-transparent py-1.5 font-mono text-xs text-zinc-100 outline-none placeholder:text-zinc-500"
                                        />
                                        <button
                                          type="button"
                                          aria-label={visible ? 'Скрыть ключ' : 'Показать ключ'}
                                          onClick={() => setShowKey((p) => ({ ...p, [provider.name]: !visible }))}
                                          className="ml-1.5 rounded p-1 text-zinc-500 transition hover:text-zinc-200"
                                        >
                                          {visible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                                        </button>
                                      </div>
                                      <button
                                        type="button"
                                        disabled={!draft.trim() || isSavingThis}
                                        onClick={() =>
                                          saveKeyMut.mutate({ name: provider.name, apiKey: draft.trim() })
                                        }
                                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-white transition disabled:cursor-not-allowed disabled:opacity-40 ${
                                          isJustSaved
                                            ? 'bg-emerald-600 hover:bg-emerald-500'
                                            : 'bg-[#6c8cd5] hover:bg-[#7d9be0]'
                                        }`}
                                      >
                                        {isSavingThis ? (
                                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        ) : (
                                          <Check className="h-3.5 w-3.5" />
                                        )}
                                        <span>{isJustSaved ? 'Сохранено' : 'Сохранить'}</span>
                                      </button>
                                    </div>
                                  ) : (
                                    <p className="text-[11px] text-zinc-500">
                                      Изменять API-ключи может только администратор (ADMIN).
                                    </p>
                                  )}
                                </div>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirmClearAi}
        title="Сбросить настройки AI-ассистента?"
        description="Сохранённые через интерфейс ключ Google Gemini и адрес Ollama будут удалены."
        confirmLabel="Сбросить"
        loading={clearAiConfigMut.isPending}
        onCancel={() => setConfirmClearAi(false)}
        onConfirm={() => {
          clearAiConfigMut.mutate(undefined, {
            onSettled: () => setConfirmClearAi(false),
          });
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDeleteProvider)}
        title="Удалить API-ключ провайдера?"
        description={
          pendingDeleteProvider
            ? `Ключ для «${pendingDeleteProvider.displayName}» будет удалён из зашифрованного хранилища.`
            : undefined
        }
        confirmLabel="Удалить ключ"
        loading={deleteKeyMut.isPending}
        onCancel={() => setPendingDeleteProvider(null)}
        onConfirm={() => {
          if (!pendingDeleteProvider) return;
          deleteKeyMut.mutate(pendingDeleteProvider.name, {
            onSettled: () => setPendingDeleteProvider(null),
          });
        }}
      />
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl space-y-4 p-4">
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-44 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      }
    >
      <SettingsPageContent />
    </Suspense>
  );
}
