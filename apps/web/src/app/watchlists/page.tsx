'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  ExternalLink,
  EyeOff,
  Pause,
  Play,
  Plus,
  Radio,
  Send,
  ShieldAlert,
  Trash2,
  Webhook,
} from 'lucide-react';
import {
  api,
  type AlertItem,
  type EntityKind,
  type Severity,
  type WatchlistItem,
} from '@/lib/api';
import {
  Badge,
  Button,
  EmptyState,
  GlassSelect,
  QueryError,
  SeverityBadge,
  Skeleton,
  type SelectOption,
} from '@/components/ui/primitives';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { cn } from '@/lib/utils';

type ActiveTab = 'alerts' | 'watchlists';
type AlertStatusFilter = 'ALL' | AlertItem['status'];

const ALERT_STATUS_FILTERS: Array<{ value: AlertStatusFilter; label: string }> = [
  { value: 'ALL', label: 'Все' },
  { value: 'NEW', label: 'Новые' },
  { value: 'ACKED', label: 'Подтверждённые' },
  { value: 'RESOLVED', label: 'Решённые' },
  { value: 'DISMISSED', label: 'Скрытые' },
];

const ALERT_STATUS_META: Record<AlertItem['status'], { label: string; className: string }> = {
  NEW: {
    label: 'НОВЫЙ',
    className: 'border-[#6c8cd5]/40 bg-[#6c8cd5]/15 text-[#98aee2]',
  },
  ACKED: {
    label: 'ПОДТВЕРЖДЁН',
    className: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
  },
  RESOLVED: {
    label: 'РЕШЁН',
    className: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  },
  DISMISSED: {
    label: 'СКРЫТ',
    className: 'border-white/[0.08] bg-white/[0.03] text-zinc-500',
  },
};

const TRIGGER_OPTIONS: SelectOption[] = [
  {
    value: 'ENTITY_VALUE',
    label: 'Значение сущности',
    hint: 'Совпадение по типу и подстроке значения сущности',
  },
  {
    value: 'PROVIDER_FINDING',
    label: 'Находка провайдера',
    hint: 'Срабатывает при появлении находки нужной критичности',
  },
  {
    value: 'RISK_SCORE',
    label: 'Порог риск-скора',
    hint: 'Срабатывает при превышении заданного риск-скора',
  },
];

const TRIGGER_LABELS: Record<WatchlistItem['trigger'], string> = {
  ENTITY_VALUE: 'Значение сущности',
  PROVIDER_FINDING: 'Находка провайдера',
  RISK_SCORE: 'Риск-скор',
};

const ENTITY_KIND_OPTIONS: SelectOption[] = [
  { value: '', label: 'Любой тип сущности' },
  { value: 'EMAIL', label: 'EMAIL' },
  { value: 'USERNAME', label: 'USERNAME' },
  { value: 'DOMAIN', label: 'DOMAIN' },
  { value: 'IP', label: 'IP' },
  { value: 'PHONE', label: 'PHONE' },
  { value: 'CRYPTO_WALLET', label: 'CRYPTO_WALLET' },
  { value: 'SOCIAL_PROFILE', label: 'SOCIAL_PROFILE' },
  { value: 'COMPANY', label: 'COMPANY' },
  { value: 'PERSON', label: 'PERSON' },
  { value: 'ASN', label: 'ASN' },
  { value: 'HASH', label: 'HASH' },
  { value: 'URL', label: 'URL' },
];

const SEVERITY_OPTIONS: SelectOption[] = [
  { value: 'INFO', label: 'INFO — информационная' },
  { value: 'LOW', label: 'LOW — низкая' },
  { value: 'MEDIUM', label: 'MEDIUM — средняя' },
  { value: 'HIGH', label: 'HIGH — высокая' },
  { value: 'CRITICAL', label: 'CRITICAL — критическая' },
];

export default function WatchlistsPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<ActiveTab>('alerts');
  const [statusFilter, setStatusFilter] = useState<AlertStatusFilter>('ALL');
  const [pendingDeleteRule, setPendingDeleteRule] = useState<{ id: string; name: string } | null>(null);

  // Create watchlist form state
  const [name, setName] = useState('');
  const [trigger, setTrigger] = useState<WatchlistItem['trigger']>('ENTITY_VALUE');
  const [kind, setKind] = useState<string>('');
  const [contains, setContains] = useState('');
  const [minSeverity, setMinSeverity] = useState<Severity>('HIGH');
  const [minScore, setMinScore] = useState('50');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [telegramBotToken, setTelegramBotToken] = useState('');
  const [telegramChatId, setTelegramChatId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const alertsQuery = useQuery({
    queryKey: ['alerts', statusFilter],
    queryFn: () =>
      api.alerts(statusFilter === 'ALL' ? '' : `?status=${encodeURIComponent(statusFilter)}`),
  });

  const watchlistsQuery = useQuery({
    queryKey: ['watchlists'],
    queryFn: () => api.watchlists(),
  });

  const updateAlertMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: AlertItem['status'] }) =>
      api.updateAlertStatus(id, status),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['alerts'] });
    },
  });

  const createWatchlistMut = useMutation({
    mutationFn: (payload: {
      name: string;
      trigger: WatchlistItem['trigger'];
      pattern: Record<string, unknown>;
      isActive: boolean;
    }) => api.createWatchlist(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['watchlists'] });
      setName('');
      setKind('');
      setContains('');
      setMinSeverity('HIGH');
      setMinScore('50');
      setWebhookUrl('');
      setTelegramBotToken('');
      setTelegramChatId('');
      setFormError(null);
      setFormSuccess('Правило мониторинга создано и активировано.');
    },
    onError: (err: Error) => {
      setFormSuccess(null);
      setFormError(err.message || 'Не удалось создать правило.');
    },
  });

  const toggleWatchlistMut = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.updateWatchlist(id, { isActive }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['watchlists'] });
    },
  });

  const deleteWatchlistMut = useMutation({
    mutationFn: (id: string) => api.deleteWatchlist(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['watchlists'] });
    },
  });

  const alertItems = useMemo(() => alertsQuery.data?.items ?? [], [alertsQuery.data]);
  const newAlerts = useMemo(
    () => alertItems.filter((a) => a.status === 'NEW'),
    [alertItems],
  );
  const newAlertCount = newAlerts.length;
  const watchlists = useMemo(() => watchlistsQuery.data ?? [], [watchlistsQuery.data]);

  // Mark currently visible NEW alerts as seen so unread badges in topbar/sidebar clear immediately
  useEffect(() => {
    if (tab !== 'alerts' || newAlerts.length === 0) return;
    try {
      const raw = window.localStorage.getItem('osint:seen-alerts');
      const parsed = raw ? JSON.parse(raw) : [];
      const prev: string[] = Array.isArray(parsed)
        ? parsed.filter((x): x is string => typeof x === 'string')
        : [];
      const next = Array.from(new Set([...prev, ...newAlerts.map((a) => a.id)])).slice(-300);
      if (next.length !== prev.length) {
        window.localStorage.setItem('osint:seen-alerts', JSON.stringify(next));
        window.dispatchEvent(new Event('osint:alerts-seen'));
      }
    } catch {
      // ignore storage errors
    }
  }, [tab, newAlerts]);

  const markAllReadMut = useMutation({
    mutationFn: async () => {
      await Promise.all(newAlerts.map((a) => api.updateAlertStatus(a.id, 'ACKED')));
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['alerts'] });
    },
  });

  function handleCreateWatchlist(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Укажите название правила мониторинга.');
      return;
    }

    const pattern: Record<string, unknown> = {};
    if (trigger === 'ENTITY_VALUE') {
      if (kind) pattern.kind = kind as EntityKind;
      if (contains.trim()) pattern.contains = contains.trim();
      if (!pattern.kind && !pattern.contains) {
        setFormError('Укажите тип сущности или подстроку для поиска.');
        return;
      }
    } else if (trigger === 'PROVIDER_FINDING') {
      pattern.minSeverity = minSeverity;
      if (kind) pattern.kind = kind as EntityKind;
      if (contains.trim()) pattern.contains = contains.trim();
    } else if (trigger === 'RISK_SCORE') {
      const parsedScore = Number(minScore);
      if (!Number.isFinite(parsedScore) || parsedScore < 0) {
        setFormError('Укажите корректный минимальный риск-скор (число >= 0).');
        return;
      }
      pattern.minScore = parsedScore;
      if (kind) pattern.kind = kind as EntityKind;
    }

    if (webhookUrl.trim()) {
      pattern.webhookUrl = webhookUrl.trim();
    }
    if (telegramBotToken.trim() || telegramChatId.trim()) {
      if (!telegramBotToken.trim() || !telegramChatId.trim()) {
        setFormError('Для Telegram необходимо указать оба поля: Bot Token и Chat ID.');
        return;
      }
      pattern.telegramBotToken = telegramBotToken.trim();
      pattern.telegramChatId = telegramChatId.trim();
    }

    createWatchlistMut.mutate({
      name: trimmedName,
      trigger,
      pattern,
      isActive: true,
    });
  }

  return (
    <div className="mx-auto max-w-6xl animate-fade-up space-y-6 pb-12">
      <header className="ledger-heading flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">Мониторинг и уведомления</p>
          <h1 className="mt-1.5 text-3xl font-semibold tracking-tight text-white">
            Вотчлисты и алерты
          </h1>
          <p className="mt-1.5 max-w-2xl text-xs leading-5 text-zinc-400">
            Автоматическое отслеживание сущностей, критических находок и порогов риска с доставкой в
            входящие, Webhook или Telegram.
          </p>
        </div>

        <div className="liquid-glass-pill inline-flex self-start rounded-xl p-1 sm:self-auto">
          <button
            type="button"
            onClick={() => setTab('alerts')}
            className={cn(
              'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors',
              tab === 'alerts'
                ? 'bg-[#6c8cd5]/20 text-white border border-[#6c8cd5]/40'
                : 'text-zinc-400 hover:text-zinc-100 border border-transparent',
            )}
          >
            <Bell className="h-3.5 w-3.5" />
            <span>Алерты</span>
            {newAlertCount > 0 && (
              <span className="rounded-full bg-[#6c8cd5] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                {newAlertCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('watchlists')}
            className={cn(
              'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors',
              tab === 'watchlists'
                ? 'bg-[#6c8cd5]/20 text-white border border-[#6c8cd5]/40'
                : 'text-zinc-400 hover:text-zinc-100 border border-transparent',
            )}
          >
            <Radio className="h-3.5 w-3.5" />
            <span>Правила мониторинга</span>
            <span className="rounded-full bg-white/[0.08] px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
              {watchlists.length}
            </span>
          </button>
        </div>
      </header>

      {tab === 'alerts' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#121216] px-4 py-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {ALERT_STATUS_FILTERS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setStatusFilter(item.value)}
                  className={cn(
                    'filter-chip',
                    statusFilter === item.value &&
                      'border-[#6c8cd5]/40 bg-[#6c8cd5]/15 text-white hover:bg-[#6c8cd5]/20',
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3">
              {newAlertCount > 0 && (
                <button
                  type="button"
                  disabled={markAllReadMut.isPending}
                  onClick={() => markAllReadMut.mutate()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:bg-white/[0.08] hover:text-white disabled:opacity-50"
                >
                  <CheckCheck className="h-3.5 w-3.5 text-emerald-400" />
                  {markAllReadMut.isPending ? 'Отмечаю…' : 'Прочитать все'}
                </button>
              )}
              <span className="font-mono text-[11px] text-zinc-500">
                Показано: {alertItems.length}
              </span>
            </div>
          </div>

          {alertsQuery.isLoading && (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-28" />
              ))}
            </div>
          )}

          {alertsQuery.isError && <QueryError error={alertsQuery.error} />}

          {!alertsQuery.isLoading && !alertsQuery.isError && alertItems.length === 0 && (
            <EmptyState
              title="Алертов нет"
              description={
                statusFilter === 'ALL'
                  ? 'Когда сработает правило мониторинга, уведомление появится в этом списке.'
                  : 'Нет алертов с выбранным статусом. Попробуйте переключить фильтр.'
              }
              action={
                statusFilter !== 'ALL' ? (
                  <Button variant="secondary" onClick={() => setStatusFilter('ALL')}>
                    Показать все алерты
                  </Button>
                ) : (
                  <Button variant="secondary" onClick={() => setTab('watchlists')}>
                    Настроить правила мониторинга
                  </Button>
                )
              }
            />
          )}

          {alertItems.length > 0 && (
            <div className="space-y-3">
              {alertItems.map((alert) => {
                const statusMeta = ALERT_STATUS_META[alert.status];
                const isUpdating =
                  updateAlertMut.isPending && updateAlertMut.variables?.id === alert.id;

                return (
                  <article
                    key={alert.id}
                    className={cn(
                      'wb-card rounded-xl p-4 sm:p-5',
                      alert.status === 'NEW' && 'border-l-2 border-l-[#6c8cd5]',
                    )}
                  >
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <SeverityBadge severity={alert.severity} />
                          <Badge value={statusMeta.label} className={statusMeta.className} />
                          <time className="font-mono text-[11px] text-zinc-500">
                            {new Date(alert.createdAt).toLocaleString('ru')}
                          </time>
                        </div>

                        <h2 className="text-sm font-semibold text-white">{alert.title}</h2>
                        <p className="text-xs leading-5 text-zinc-400">{alert.description}</p>

                        {alert.investigationId && (
                          <div className="pt-1">
                            <Link
                              href={`/investigations/${alert.investigationId}`}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#121216] px-2.5 py-1 text-[11px] font-medium text-[#98aee2] transition hover:border-[#6c8cd5]/40 hover:text-white"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Открыть доску расследования
                            </Link>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                        {alert.status !== 'ACKED' && (
                          <Button
                            variant="secondary"
                            loading={isUpdating && updateAlertMut.variables?.status === 'ACKED'}
                            disabled={isUpdating}
                            onClick={() =>
                              updateAlertMut.mutate({ id: alert.id, status: 'ACKED' })
                            }
                            className="px-3 py-1.5 text-xs"
                          >
                            <Check className="h-3.5 w-3.5 text-amber-300" />
                            Подтвердить
                          </Button>
                        )}
                        {alert.status !== 'RESOLVED' && (
                          <Button
                            variant="secondary"
                            loading={isUpdating && updateAlertMut.variables?.status === 'RESOLVED'}
                            disabled={isUpdating}
                            onClick={() =>
                              updateAlertMut.mutate({ id: alert.id, status: 'RESOLVED' })
                            }
                            className="px-3 py-1.5 text-xs"
                          >
                            <CheckCheck className="h-3.5 w-3.5 text-emerald-400" />
                            Решить
                          </Button>
                        )}
                        {alert.status !== 'DISMISSED' && (
                          <Button
                            variant="ghost"
                            loading={isUpdating && updateAlertMut.variables?.status === 'DISMISSED'}
                            disabled={isUpdating}
                            onClick={() =>
                              updateAlertMut.mutate({ id: alert.id, status: 'DISMISSED' })
                            }
                            className="px-3 py-1.5 text-xs"
                          >
                            <EyeOff className="h-3.5 w-3.5" />
                            Скрыть
                          </Button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === 'watchlists' && (
        <div className="grid gap-6 lg:grid-cols-[400px_minmax(0,1fr)]">
          {/* Create Watchlist Form */}
          <section className="wb-card h-fit rounded-xl border border-white/[0.08] bg-[#121216] p-5">
            <div className="flex items-center gap-2.5 border-b border-white/[0.08] pb-3.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#6c8cd5]/30 bg-[#6c8cd5]/15 text-[#98aee2]">
                <Plus className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">Новое правило</h2>
                <p className="text-[11px] text-zinc-500">Автоматический триггер для алертов</p>
              </div>
            </div>

            <form onSubmit={handleCreateWatchlist} className="mt-4 space-y-4">
              <div>
                <label className="field-label mb-1.5 block">Название правила</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Например: Упоминание корпоративного домена"
                  className="field text-xs"
                />
              </div>

              <div>
                <label className="field-label mb-1.5 block">Тип триггера</label>
                <GlassSelect
                  value={trigger}
                  ariaLabel="Тип триггера"
                  onChange={(v) => setTrigger(v as WatchlistItem['trigger'])}
                  options={TRIGGER_OPTIONS}
                />
              </div>

              {/* Dynamic pattern fields */}
              <div className="space-y-3 rounded-xl border border-white/[0.07] bg-[#18181b]/70 p-3.5">
                <p className="eyebrow">Условия срабатывания</p>

                <div>
                  <label className="field-label mb-1.5 block">Тип сущности (опционально)</label>
                  <GlassSelect
                    value={kind}
                    ariaLabel="Тип сущности"
                    onChange={setKind}
                    options={ENTITY_KIND_OPTIONS}
                    placeholder="Любой тип сущности"
                  />
                </div>

                {(trigger === 'ENTITY_VALUE' || trigger === 'PROVIDER_FINDING') && (
                  <div>
                    <label className="field-label mb-1.5 block">
                      {trigger === 'ENTITY_VALUE'
                        ? 'Содержит подстроку'
                        : 'Ключевое слово в находке (опционально)'}
                    </label>
                    <input
                      type="text"
                      value={contains}
                      onChange={(e) => setContains(e.target.value)}
                      placeholder={
                        trigger === 'ENTITY_VALUE' ? '@example.com, 185.220.' : 'breach, malware…'
                      }
                      className="field text-xs"
                    />
                  </div>
                )}

                {trigger === 'PROVIDER_FINDING' && (
                  <div>
                    <label className="field-label mb-1.5 block">Минимальная критичность</label>
                    <GlassSelect
                      value={minSeverity}
                      ariaLabel="Минимальная критичность"
                      onChange={(v) => setMinSeverity(v as Severity)}
                      options={SEVERITY_OPTIONS}
                    />
                  </div>
                )}

                {trigger === 'RISK_SCORE' && (
                  <div>
                    <label className="field-label mb-1.5 block">Минимальный риск-скор</label>
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      value={minScore}
                      onChange={(e) => setMinScore(e.target.value)}
                      placeholder="50"
                      className="field font-mono text-xs"
                    />
                  </div>
                )}
              </div>

              {/* Optional external notifications */}
              <div className="space-y-3 rounded-xl border border-white/[0.07] bg-[#18181b]/70 p-3.5">
                <p className="eyebrow">Внешние уведомления (опционально)</p>

                <div>
                  <label className="field-label mb-1.5 flex items-center gap-1.5">
                    <Webhook className="h-3 w-3 text-zinc-400" />
                    Webhook URL
                  </label>
                  <input
                    type="url"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder="https://hooks.example.com/osint"
                    className="field font-mono text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="field-label mb-1.5 flex items-center gap-1.5">
                      <Send className="h-3 w-3 text-zinc-400" />
                      Telegram Bot Token
                    </label>
                    <input
                      type="password"
                      value={telegramBotToken}
                      onChange={(e) => setTelegramBotToken(e.target.value)}
                      placeholder="123456:ABC-DEF…"
                      className="field font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="field-label mb-1.5 block">Telegram Chat ID</label>
                    <input
                      type="text"
                      value={telegramChatId}
                      onChange={(e) => setTelegramChatId(e.target.value)}
                      placeholder="-1001234567890"
                      className="field font-mono text-xs"
                    />
                  </div>
                </div>
              </div>

              {formError && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {formSuccess && (
                <div className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{formSuccess}</span>
                </div>
              )}

              <Button type="submit" loading={createWatchlistMut.isPending} className="w-full">
                <Plus className="h-4 w-4" />
                Создать правило
              </Button>
            </form>
          </section>

          {/* Watchlists List */}
          <section className="space-y-3">
            <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#121216] px-4 py-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-[#6c8cd5]" />
                <h2 className="text-sm font-semibold text-white">Активные и приостановленные правила</h2>
              </div>
              <span className="font-mono text-[11px] text-zinc-500">
                Всего: {watchlists.length}
              </span>
            </div>

            {watchlistsQuery.isLoading && (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-24" />
                ))}
              </div>
            )}

            {watchlistsQuery.isError && <QueryError error={watchlistsQuery.error} />}

            {!watchlistsQuery.isLoading && !watchlistsQuery.isError && watchlists.length === 0 && (
              <EmptyState
                title="Правил мониторинга пока нет"
                description="Создайте первое правило слева, чтобы автоматически получать алерты при совпадении сущностей, находок или риск-скора."
              />
            )}

            {watchlists.length > 0 && (
              <div className="space-y-3">
                {watchlists.map((item) => {
                  const pattern = item.pattern ?? {};
                  const pKind = typeof pattern.kind === 'string' ? pattern.kind : null;
                  const pContains = typeof pattern.contains === 'string' ? pattern.contains : null;
                  const pMinSeverity =
                    typeof pattern.minSeverity === 'string' ? pattern.minSeverity : null;
                  const pMinScore =
                    typeof pattern.minScore === 'number' ? pattern.minScore : null;
                  const hasWebhook = Boolean(pattern.webhookUrl);
                  const hasTelegram = Boolean((pattern.hasTelegramToken || pattern.telegramBotToken) && pattern.telegramChatId);

                  const isToggling =
                    toggleWatchlistMut.isPending && toggleWatchlistMut.variables?.id === item.id;
                  const isDeleting =
                    deleteWatchlistMut.isPending && deleteWatchlistMut.variables === item.id;

                  return (
                    <article
                      key={item.id}
                      className={cn(
                        'wb-card rounded-xl p-4 transition-opacity',
                        !item.isActive && 'opacity-70',
                      )}
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={cn(
                                'inline-flex h-2 w-2 rounded-full',
                                item.isActive ? 'bg-emerald-400' : 'bg-zinc-600',
                              )}
                            />
                            <h3 className="truncate text-sm font-semibold text-white">
                              {item.name}
                            </h3>
                            <Badge
                              value={item.isActive ? 'АКТИВНО' : 'ПАУЗА'}
                              className={
                                item.isActive
                                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                                  : 'border-white/[0.08] bg-white/[0.04] text-zinc-500'
                              }
                            />
                            <Badge
                              value={TRIGGER_LABELS[item.trigger]}
                              className="border-[#6c8cd5]/30 bg-[#6c8cd5]/10 text-[#98aee2]"
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            {pKind && (
                              <span className="rounded-md border border-white/[0.08] bg-[#121216] px-2 py-0.5 font-mono text-zinc-300">
                                kind: {pKind}
                              </span>
                            )}
                            {pContains && (
                              <span className="rounded-md border border-white/[0.08] bg-[#121216] px-2 py-0.5 font-mono text-zinc-300">
                                contains: &ldquo;{pContains}&rdquo;
                              </span>
                            )}
                            {pMinSeverity && <SeverityBadge severity={pMinSeverity} />}
                            {pMinScore !== null && (
                              <span className="rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 font-mono text-amber-300">
                                risk &ge; {pMinScore}
                              </span>
                            )}
                            {hasWebhook && (
                              <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#121216] px-2 py-0.5 text-zinc-400">
                                <Webhook className="h-3 w-3 text-[#6c8cd5]" />
                                Webhook
                              </span>
                            )}
                            {hasTelegram && (
                              <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#121216] px-2 py-0.5 text-zinc-400">
                                <Send className="h-3 w-3 text-[#6c8cd5]" />
                                Telegram
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-3 font-mono text-[10px] text-zinc-500">
                            <span>Срабатываний: {item._count?.alerts ?? 0}</span>
                            <span>·</span>
                            <span>Создано: {new Date(item.createdAt).toLocaleString('ru')}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 sm:shrink-0">
                          <Button
                            variant="secondary"
                            loading={isToggling}
                            disabled={isToggling || isDeleting}
                            onClick={() =>
                              toggleWatchlistMut.mutate({
                                id: item.id,
                                isActive: !item.isActive,
                              })
                            }
                            className="px-3 py-1.5 text-xs"
                          >
                            {item.isActive ? (
                              <>
                                <Pause className="h-3.5 w-3.5 text-amber-300" />
                                Пауза
                              </>
                            ) : (
                              <>
                                <Play className="h-3.5 w-3.5 text-emerald-400" />
                                Включить
                              </>
                            )}
                          </Button>
                          <Button
                            variant="danger"
                            loading={isDeleting}
                            disabled={isToggling || isDeleting}
                            onClick={() => setPendingDeleteRule({ id: item.id, name: item.name })}
                            className="px-2.5 py-1.5 text-xs"
                            title="Удалить правило"
                            aria-label="Удалить правило"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteRule)}
        title="Удалить правило Watchlist?"
        description={
          pendingDeleteRule
            ? `Правило «${pendingDeleteRule.name}» будет удалено без возможности восстановления.`
            : undefined
        }
        confirmLabel="Удалить правило"
        loading={deleteWatchlistMut.isPending}
        onCancel={() => setPendingDeleteRule(null)}
        onConfirm={() => {
          if (!pendingDeleteRule) return;
          deleteWatchlistMut.mutate(pendingDeleteRule.id, {
            onSettled: () => setPendingDeleteRule(null),
          });
        }}
      />
    </div>
  );
}
