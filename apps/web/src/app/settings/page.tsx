'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bot,
  Check,
  ChevronDown,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  RotateCcw,
  Search,
  Trash2,
  Wifi,
} from 'lucide-react';
import { safeHttpUrl } from '@/lib/utils';
import { api, type Provider } from '@/lib/api';
import { useAuth } from '@/components/providers';
import { Badge, Button, QueryError, Skeleton } from '@/components/ui/primitives';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  ENTITY_KIND_LABELS,
  getProviderBlockId,
  groupProvidersIntoBlocks,
  PROVIDER_BLOCKS,
  type ProviderBlockId,
} from '@/lib/provider-blocks';

type AccessFilter = 'all' | 'active' | 'free' | 'keys' | 'disabled';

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

function SettingsPageContent() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const focusedProvider = searchParams.get('provider') || '';
  const { session } = useAuth();
  const isAdmin = session?.role === 'ADMIN';
  const providers = useQuery({ queryKey: ['providers'], queryFn: api.providers });
  const aiStatus = useQuery({ queryKey: ['ai-status'], queryFn: api.aiStatus });

  const [confirmClearAi, setConfirmClearAi] = useState(false);
  const [pendingDeleteProvider, setPendingDeleteProvider] = useState<{ name: string; displayName: string } | null>(null);
  const [aiGeminiKey, setAiGeminiKey] = useState('');
  const [aiGeminiModel, setAiGeminiModel] = useState('');
  const [aiOllamaUrl, setAiOllamaUrl] = useState('');
  const [showAiKey, setShowAiKey] = useState(false);

  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [showKey, setShowKey] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<AccessFilter>('all');
  const [blockFilter, setBlockFilter] = useState<'all' | ProviderBlockId>('all');
  const [entityFilter, setEntityFilter] = useState<string>('all');
  const [collapsedBlocks, setCollapsedBlocks] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const lastFocusedRef = useRef<string | null>(null);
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
    }, 120);
    return () => clearTimeout(timer);
  }, [focusedProvider, providers.data]);

  const saveAiConfigMut = useMutation({
    mutationFn: () =>
      api.setAiConfig({
        ...(aiGeminiKey.trim() ? { geminiApiKey: aiGeminiKey.trim() } : {}),
        ...(aiGeminiModel.trim() ? { geminiModel: aiGeminiModel.trim() } : {}),
        ...(aiOllamaUrl.trim() ? { ollamaUrl: aiOllamaUrl.trim() } : {}),
      }),
    onSuccess: (res) => {
      setAiGeminiKey('');
      setFeedback({
        type: 'ok',
        text:
          res.geminiConfigured || res.ollamaConfigured
            ? `AI-ассистент активирован (${res.geminiConfigured ? res.geminiModel : res.ollamaModel}) и сохранён в зашифрованной БД`
            : 'Настройки AI сохранены',
      });
      queryClient.invalidateQueries({ queryKey: ['ai-status'] });
    },
    onError: (err) => {
      setFeedback({ type: 'err', text: `Ошибка настройки AI: ${(err as Error).message}` });
    },
  });

  const clearAiConfigMut = useMutation({
    mutationFn: () => api.clearAiConfig(),
    onSuccess: () => {
      setAiGeminiKey('');
      setAiGeminiModel('');
      setAiOllamaUrl('');
      setFeedback({ type: 'ok', text: 'UI-настройки AI сброшены к значениям из .env' });
      queryClient.invalidateQueries({ queryKey: ['ai-status'] });
    },
    onError: (err) => {
      setFeedback({ type: 'err', text: `Ошибка сброса AI: ${(err as Error).message}` });
    },
  });

  const saveKeyMut = useMutation({
    mutationFn: ({ name, apiKey }: { name: string; apiKey: string }) => api.setProviderKey(name, apiKey),
    onSuccess: (res, vars) => {
      setDrafts((p) => ({ ...p, [vars.name]: '' }));
      setFeedback({ type: 'ok', text: `Ключ для «${res.name}» зашифрован в PostgreSQL и сразу активирован` });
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

  const matchesSearch = useCallback(
    (p: Provider) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      const blockTitle = PROVIDER_BLOCKS[getProviderBlockId(p.name)].title.toLowerCase();
      return (
        p.displayName.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        blockTitle.includes(q) ||
        (p.description ?? '').toLowerCase().includes(q) ||
        p.supports.some((s) => s.toLowerCase().includes(q))
      );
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

  // Faceted counts: each filter group's counts reflect all OTHER active filters!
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

  // Final filtered & grouped list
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

  const hasActiveFilters =
    filterTab !== 'all' || blockFilter !== 'all' || entityFilter !== 'all' || search.trim().length > 0;

  const allCollapsed =
    groupedBlocks.length > 0 && groupedBlocks.every((b) => Boolean(collapsedBlocks[b.meta.id]));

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
    <div className="mx-auto max-w-6xl animate-fade-up space-y-6 pb-12">
      <header className="flex flex-col gap-4 border-b border-white/[0.08] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="eyebrow">Источники данных</p>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-tight text-white">Провайдеры и API-ключи</h1>
          <p className="mt-1.5 max-w-2xl text-xs leading-5 text-zinc-400">
            40+ бесплатных OSINT-источников и баз утечек работают сразу из коробки. Все провайдеры сгруппированы по логическим блокам, а ключи шифруются в PostgreSQL (AES-256-GCM) и сохраняются после перезагрузок.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 font-mono text-emerald-300">
            {list.filter((p) => p.enabled).length} / {list.length} активны
          </span>
        </div>
      </header>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs ${
            feedback.type === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="text-zinc-400 hover:text-white">
            ✕
          </button>
        </div>
      )}

      {/* AI Assistant Project Configuration (Gemini / Ollama) */}
      <section className="glass-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#6c8cd5]/35 bg-[#6c8cd5]/15 text-[#98aee2]">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">AI-ассистент 0xDash</h2>
              <p className="text-[11px] text-zinc-400">
                Платформа полностью работает и без AI. Задайте API-ключ Gemini или URL Ollama, чтобы включить помощника на доске.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              value={aiStatus.data?.geminiConfigured ? `Gemini активен (${aiStatus.data.geminiModel})` : 'Gemini не задан'}
              className={
                aiStatus.data?.geminiConfigured
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-white/[0.07] bg-white/[0.03] text-zinc-400'
              }
            />
            <Badge
              value={aiStatus.data?.ollamaConfigured ? `Ollama (${aiStatus.data.ollamaModel})` : 'Ollama не задан'}
              className={
                aiStatus.data?.ollamaConfigured
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-white/[0.07] bg-white/[0.03] text-zinc-400'
              }
            />
          </div>
        </div>

        {isAdmin ? (
          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <label className="field-label mb-1 block">
                Gemini API Key {aiStatus.data?.maskedGeminiKey ? `(${aiStatus.data.maskedGeminiKey} · ${aiStatus.data.geminiKeySource})` : ''}
              </label>
              <div className="relative">
                <input
                  type={showAiKey ? 'text' : 'password'}
                  value={aiGeminiKey}
                  onChange={(e) => setAiGeminiKey(e.target.value)}
                  placeholder="AIzaSy…"
                  className="field pr-9 py-1.5 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowAiKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200"
                >
                  {showAiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
            <div>
              <label className="field-label mb-1 block">Модель Gemini</label>
              <input
                type="text"
                value={aiGeminiModel}
                onChange={(e) => setAiGeminiModel(e.target.value)}
                placeholder={aiStatus.data?.geminiModel || 'gemini-helium'}
                className="field py-1.5 font-mono text-xs"
              />
            </div>
            <div>
              <label className="field-label mb-1 block">Ollama URL (опционально)</label>
              <input
                type="text"
                value={aiOllamaUrl}
                onChange={(e) => setAiOllamaUrl(e.target.value)}
                placeholder={aiStatus.data?.ollamaUrlConfigured || 'http://host.docker.internal:11434'}
                className="field py-1.5 font-mono text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2 md:col-span-3">
              <Button
                variant="primary"
                loading={saveAiConfigMut.isPending}
                disabled={!aiGeminiKey.trim() && !aiGeminiModel.trim() && !aiOllamaUrl.trim()}
                onClick={() => saveAiConfigMut.mutate()}
              >
                <KeyRound className="h-3.5 w-3.5" /> Сохранить и активировать AI
              </Button>
              {(aiStatus.data?.geminiKeySource === 'ui' || aiStatus.data?.ollamaSource === 'ui') && (
                <Button
                  variant="ghost"
                  loading={clearAiConfigMut.isPending}
                  onClick={() => setConfirmClearAi(true)}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Сбросить UI-ключ
                </Button>
              )}
            </div>
          </div>
        ) : (
          <p className="text-xs text-zinc-400">
            Настройка API-ключа проекта для AI-ассистента доступна только пользователям с ролью <b className="text-zinc-200">ADMIN</b>.
          </p>
        )}
      </section>

      <section>
        <div className="glass-panel p-5 space-y-4">
          {/* Header + Faceted Status/Access Tabs */}
          <div className="flex flex-col gap-3 border-b border-white/[0.07] pb-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-2">
              <Wifi className="h-4 w-4 text-[#98aee2]" />
              <h2 className="text-sm font-semibold text-white">Каталог провайдеров</h2>
              <span className="rounded-md bg-white/[0.06] px-2 py-0.5 font-mono text-[10.5px] text-zinc-300">
                Показано: {totalShown}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', `Все (${accessCounts.all})`],
                  ['active', `Активные (${accessCounts.active})`],
                  ['free', `Бесплатные (${accessCounts.free})`],
                  ['keys', `С API-ключом (${accessCounts.keys})`],
                  ['disabled', `Отключённые (${accessCounts.disabled})`],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterTab(tab)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                    filterTab === tab
                      ? 'bg-[#6c8cd5] text-white'
                      : 'bg-[#1c1c20] text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Search + Entity Kind Filter + Controls */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск по названию, категории, описанию или типу (EMAIL, PHONE, IP…)"
                className="w-full rounded-lg border border-white/[0.07] bg-[#141416] py-2 pl-9 pr-3 text-xs text-zinc-200 outline-none placeholder:text-zinc-500 focus:border-[#6c8cd5]"
              />
            </div>

            <select
              value={entityFilter}
              onChange={(e) => setEntityFilter(e.target.value)}
              aria-label="Фильтр по типу сущности"
              className="rounded-lg border border-white/[0.08] bg-[#141416] px-3 py-2 text-xs text-zinc-200 outline-none focus:border-[#6c8cd5]"
            >
              <option value="all">Все типы ({entityCounts.total})</option>
              {entityCounts.availableKinds.map((kind) => (
                <option key={kind} value={kind}>
                  {ENTITY_KIND_LABELS[kind] ?? kind} ({entityCounts.map.get(kind) ?? 0})
                </option>
              ))}
            </select>

            {groupedBlocks.length > 1 && (
              <button
                type="button"
                onClick={toggleCollapseAll}
                className="shrink-0 rounded-lg border border-white/[0.08] bg-[#1c1c20] px-3 py-2 text-[11px] font-medium text-zinc-300 transition hover:bg-[#27272c] hover:text-white"
              >
                {allCollapsed ? 'Развернуть все' : 'Свернуть все'}
              </button>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] font-medium text-rose-300 transition hover:bg-rose-500/20 hover:text-white"
              >
                <RotateCcw className="h-3 w-3" /> Сбросить
              </button>
            )}
          </div>

          {/* Faceted Logical Block Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setBlockFilter('all')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                blockFilter === 'all'
                  ? 'border-[#6c8cd5]/50 bg-[#6c8cd5]/20 text-white'
                  : 'border-white/[0.07] bg-[#141416] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span>Все блоки</span>
              <span className="font-mono text-[10px] text-zinc-400">{blockCounts.total}</span>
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
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      active
                        ? 'border-white/25 bg-white/[0.12] text-white'
                        : count === 0
                          ? 'border-white/[0.05] bg-[#141416]/60 text-zinc-500 opacity-45 hover:opacity-75'
                          : 'border-white/[0.07] bg-[#141416] text-zinc-300 hover:border-white/[0.14] hover:text-white'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                    <span>{meta.shortTitle}</span>
                    <span className="font-mono text-[10px] text-zinc-500">{count}</span>
                  </button>
                );
              })}
          </div>

          {providers.isLoading && (
            <div className="space-y-3">
              {[1, 2, 3, 4].map((x) => (
                <Skeleton key={x} className="h-16" />
              ))}
            </div>
          )}
          {providers.isError && <QueryError error={providers.error} />}

          {providers.data && groupedBlocks.length === 0 && (
            <div className="rounded-xl border border-white/[0.07] bg-[#141416] p-6 text-center space-y-2.5">
              <p className="text-xs text-zinc-400">По выбранной комбинации фильтров провайдеры не найдены.</p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#6c8cd5]/20 px-3 py-1.5 text-xs font-medium text-[#b8cdf8] transition hover:bg-[#6c8cd5]/35 hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Сбросить все фильтры
                </button>
              )}
            </div>
          )}

          {providers.data && groupedBlocks.length > 0 && (
            <div className="space-y-4">
              {groupedBlocks.map((block) => {
                const isCollapsed = Boolean(collapsedBlocks[block.meta.id]);
                return (
                  <div
                    key={block.meta.id}
                    className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121216]"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedBlocks((prev) => ({
                          ...prev,
                          [block.meta.id]: !prev[block.meta.id],
                        }))
                      }
                      className="flex w-full items-center justify-between gap-3 border-b border-white/[0.06] bg-white/[0.02] px-4 py-3 text-left transition hover:bg-white/[0.04]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className={`h-2 w-2 shrink-0 rounded-full ${block.meta.dotClass}`} />
                          <h3 className="text-xs font-semibold text-white">{block.meta.title}</h3>
                          <span className="rounded-md bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                            {block.enabledCount}/{block.providers.length}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-zinc-500">{block.meta.description}</p>
                      </div>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-zinc-500 transition-transform ${
                          isCollapsed ? '-rotate-90' : ''
                        }`}
                      />
                    </button>

                    {!isCollapsed && (
                      <div className="divide-y divide-white/[0.06] px-4">
                        {block.providers.map((provider: Provider) => {
                          const draft = drafts[provider.name] ?? '';
                          const visible = Boolean(showKey[provider.name]);
                          const isHighlighted = focusedProvider === provider.name;
                          return (
                            <article
                              id={`provider-card-${provider.name}`}
                              className={`py-4 space-y-3 transition ${
                                isHighlighted ? '-mx-4 bg-[#6c8cd5]/10 px-4 ring-1 ring-inset ring-[#6c8cd5]/45' : ''
                              }`}
                              key={provider.name}
                            >
                              <div className="flex flex-col gap-2.5 md:flex-row md:items-start md:justify-between">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="text-sm font-medium text-white">{provider.displayName}</p>
                                    <span className="font-mono text-[10px] text-zinc-500">{provider.name}</span>
                                    {safeHttpUrl(provider.homepage) && (
                                      <a
                                        href={safeHttpUrl(provider.homepage)!}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title="Получить API-ключ / сайт провайдера"
                                        className="inline-flex items-center gap-1 text-[10.5px] text-[#98aee2] hover:underline"
                                      >
                                        <span>Сайт</span>
                                        <ExternalLink className="h-3 w-3" />
                                      </a>
                                    )}
                                  </div>
                                  {provider.description && (
                                    <p className="mt-1 text-xs text-zinc-400">{provider.description}</p>
                                  )}
                                  <p className="mt-1 font-mono text-[10.5px] text-zinc-500">
                                    {provider.freeTier || 'Публичный источник'} · {provider.supports.join(', ')}
                                  </p>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <Badge value={provider.enabled ? 'READY' : 'DISABLED'} />
                                </div>
                              </div>

                              {acceptsKey(provider) && (
                                <div className="rounded-xl border border-white/[0.07] bg-[#141416] p-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400 mb-2">
                                    <span className="flex items-center gap-1.5">
                                      <KeyRound className="h-3.5 w-3.5 text-[#98aee2]" />
                                      {provider.maskedKey ? (
                                        <span>
                                          Подключён ключ: <code className="font-mono text-zinc-200">{provider.maskedKey}</code>{' '}
                                          ({provider.keySource === 'ui' ? 'в БД' : 'из .env'})
                                        </span>
                                      ) : (
                                        <span>API-ключ не задан — вставьте ключ для активации</span>
                                      )}
                                    </span>
                                    {provider.keySource === 'ui' && (
                                      <button
                                        type="button"
                                        disabled={deleteKeyMut.isPending}
                                        onClick={() => setPendingDeleteProvider({ name: provider.name, displayName: provider.displayName })}
                                        className="inline-flex items-center gap-1 text-[11px] text-rose-400 hover:text-rose-300"
                                      >
                                        <Trash2 className="h-3 w-3" /> Удалить ключ
                                      </button>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-2">
                                    <div className="flex flex-1 items-center rounded-lg border border-white/[0.08] bg-[#1c1c20] px-2.5 focus-within:border-[#6c8cd5]">
                                      <input
                                        type={visible ? 'text' : 'password'}
                                        value={draft}
                                        onChange={(e) => setDrafts((p) => ({ ...p, [provider.name]: e.target.value }))}
                                        placeholder={provider.maskedKey ? 'Заменить API-ключ…' : 'Вставьте API-ключ…'}
                                        className="w-full bg-transparent py-1.5 font-mono text-xs text-zinc-100 outline-none placeholder:text-zinc-500"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => setShowKey((p) => ({ ...p, [provider.name]: !visible }))}
                                        className="ml-1.5 text-zinc-500 hover:text-zinc-200"
                                        title={visible ? 'Скрыть' : 'Показать'}
                                      >
                                        {visible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                                      </button>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={!draft.trim() || saveKeyMut.isPending}
                                      onClick={() => saveKeyMut.mutate({ name: provider.name, apiKey: draft.trim() })}
                                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#6c8cd5] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#7d9be0] disabled:opacity-40"
                                    >
                                      <Check className="h-3.5 w-3.5" /> Сохранить
                                    </button>
                                  </div>
                                </div>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
      <ConfirmDialog
        open={confirmClearAi}
        title="Сбросить настройки AI-ассистента?"
        description="Сохранённые через интерфейс ключ Gemini и URL Ollama будут удалены."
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
            ? `Ключ для «${pendingDeleteProvider.displayName}» будет удалён из хранилища.`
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
    <Suspense fallback={<div className="p-8 text-xs text-zinc-400">Загрузка провайдеров…</div>}>
      <SettingsPageContent />
    </Suspense>
  );
}
