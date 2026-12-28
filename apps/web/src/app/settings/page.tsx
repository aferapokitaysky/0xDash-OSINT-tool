'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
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
  Search,
  ShieldCheck,
  Trash2,
  Wifi,
} from 'lucide-react';
import { safeHttpUrl } from '@/lib/utils';
import { api, type Provider } from '@/lib/api';
import { useAuth } from '@/components/providers';
import { Badge, Button, QueryError, Skeleton } from '@/components/ui/primitives';
import {
  groupProvidersIntoBlocks,
  PROVIDER_BLOCKS,
  type ProviderBlockId,
} from '@/lib/provider-blocks';

function SettingsPageContent() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const focusedProvider = searchParams.get('provider') || '';
  const { session } = useAuth();
  const isAdmin = session?.role === 'ADMIN';
  const providers = useQuery({ queryKey: ['providers'], queryFn: api.providers });
  const aiStatus = useQuery({ queryKey: ['ai-status'], queryFn: api.aiStatus });

  const [aiGeminiKey, setAiGeminiKey] = useState('');
  const [aiGeminiModel, setAiGeminiModel] = useState('');
  const [aiOllamaUrl, setAiOllamaUrl] = useState('');
  const [showAiKey, setShowAiKey] = useState(false);

  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [showKey, setShowKey] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'keys' | 'free'>('all');
  const [blockFilter, setBlockFilter] = useState<'all' | ProviderBlockId>('all');
  const [collapsedBlocks, setCollapsedBlocks] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!focusedProvider || !providers.data) return;
    setFilterTab('all');
    setBlockFilter('all');
    setSearch('');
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
  const acceptsKey = (p: Provider) => Boolean(p.supportsApiKey || p.requiresApiKey || p.name === 'shodan');
  const keyProvidersCount = list.filter(acceptsKey).length;
  const freeActiveCount = list.filter((p) => !p.requiresApiKey && p.enabled).length;

  const groupedBlocks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = list
      .filter((p) => {
        if (filterTab === 'keys') return acceptsKey(p);
        if (filterTab === 'free') return !p.requiresApiKey;
        return true;
      })
      .filter((p) => {
        if (!q) return true;
        return (
          p.displayName.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          (p.description ?? '').toLowerCase().includes(q) ||
          p.supports.some((s) => s.toLowerCase().includes(q))
        );
      });

    const blocks = groupProvidersIntoBlocks(filtered);
    if (blockFilter === 'all') return blocks;
    return blocks.filter((b) => b.meta.id === blockFilter);
  }, [list, filterTab, search, blockFilter]);

  const allBlocksCount = useMemo(() => {
    const map = new Map<ProviderBlockId, number>();
    for (const b of groupProvidersIntoBlocks(list)) {
      map.set(b.meta.id, b.providers.length);
    }
    return map;
  }, [list]);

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
                  onClick={() => clearAiConfigMut.mutate()}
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

      <section className="grid gap-5 lg:grid-cols-[1.45fr_.55fr]">
        <div className="glass-panel p-5 space-y-4">
          <div className="flex flex-col gap-3 border-b border-white/[0.07] pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Wifi className="h-4 w-4 text-[#98aee2]" />
              <h2 className="text-sm font-semibold text-white">Каталог провайдеров по блокам</h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', `Все (${list.length})`],
                  ['keys', `С API-ключом (${keyProvidersCount})`],
                  ['free', `Бесплатные (${freeActiveCount})`],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterTab(tab)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                    filterTab === tab ? 'bg-[#6c8cd5] text-white' : 'bg-[#1c1c20] text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск провайдера по названию, категории или типу (IP, DOMAIN, EMAIL, PHONE…)"
              className="w-full rounded-lg border border-white/[0.07] bg-[#141416] py-2 pl-9 pr-3 text-xs text-zinc-200 outline-none placeholder:text-zinc-500 focus:border-[#6c8cd5]"
            />
          </div>

          {/* Logical block quick-filter pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setBlockFilter('all')}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                blockFilter === 'all'
                  ? 'border-[#6c8cd5]/50 bg-[#6c8cd5]/20 text-white'
                  : 'border-white/[0.07] bg-[#141416] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Все блоки
            </button>
            {Object.values(PROVIDER_BLOCKS)
              .sort((a, b) => a.order - b.order)
              .map((meta) => {
                const count = allBlocksCount.get(meta.id) ?? 0;
                if (count === 0) return null;
                const active = blockFilter === meta.id;
                return (
                  <button
                    key={meta.id}
                    type="button"
                    onClick={() => setBlockFilter(active ? 'all' : meta.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      active
                        ? 'border-white/25 bg-white/[0.1] text-white'
                        : 'border-white/[0.07] bg-[#141416] text-zinc-400 hover:text-zinc-200'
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
            <div className="rounded-xl border border-white/[0.07] bg-[#141416] p-6 text-center text-xs text-zinc-500">
              По текущему фильтру провайдеры не найдены.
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
                                        onClick={() => deleteKeyMut.mutate(provider.name)}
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

        <aside className="space-y-4">
          <section className="wb-card rounded-2xl p-5">
            <KeyRound className="h-4 w-4 text-[#98aee2]" />
            <h2 className="mt-3 text-sm font-semibold text-white">Зашифрованное хранение в БД</h2>
            <p className="mt-1.5 text-xs leading-5 text-zinc-400">
              Все API-ключи (Gemini AI и OSINT-провайдеры) шифруются в PostgreSQL алгоритмом <code className="text-zinc-200">AES-256-GCM</code>, сохраняются после перезагрузок и никогда не передаются обратно в браузер.
            </p>
          </section>
          <section className="wb-card rounded-2xl p-5">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <h2 className="mt-3 text-sm font-semibold text-white">Карты без API-ключей</h2>
            <p className="mt-1.5 text-xs leading-5 text-zinc-400">
              Геокарты используют OpenFreeMap и данные OpenStreetMap. API-ключ не требуется; карта загружается через интернет.
            </p>
          </section>
        </aside>
      </section>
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
