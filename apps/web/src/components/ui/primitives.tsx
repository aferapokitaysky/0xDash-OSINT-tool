'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { AlertCircle, Check, ChevronDown, Inbox, Loader2 } from 'lucide-react';
import { ApiError } from '@/lib/api';

export const Button = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    loading?: boolean;
    variant?: 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';
  }
>(function Button({ className, loading, variant = 'primary', children, ...props }, ref) {
  const variants: Record<string, string> = {
    primary:
      'bg-[#ececef] text-[#141416] border border-white/20 hover:bg-white font-semibold',
    accent:
      'bg-[#6c8cd5] text-white border border-[#8aa6e8]/30 hover:bg-[#7d9be0] font-semibold',
    secondary:
      'bg-[#202024] text-zinc-200 border border-white/[0.09] hover:bg-[#27272c] hover:text-white',
    ghost:
      'bg-transparent text-zinc-400 border border-transparent hover:bg-[#27272c] hover:text-zinc-100',
    danger:
      'bg-rose-500/15 text-rose-200 border border-rose-500/30 hover:bg-rose-500/25',
  };

  return (
    <button
      ref={ref}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-[13px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6c8cd5] disabled:cursor-not-allowed disabled:opacity-45',
        variants[variant],
        className,
      )}
      {...props}
      disabled={loading || props.disabled}
      aria-busy={loading || undefined}
    >
      {loading && <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />}
      {children}
    </button>
  );
});

export interface SelectOption {
  value: string;
  label: string;
  hint?: string;
}

export function GlassSelect({
  value,
  onChange,
  options,
  placeholder = 'Выберите значение…',
  className,
  compact = false,
  ariaLabel,
}: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  className?: string;
  compact?: boolean;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [focusIdx, setFocusIdx] = useState<number>(-1);
  const scrollByKeyboardRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    function onDocPointer(e: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', onDocPointer);
    return () => document.removeEventListener('pointerdown', onDocPointer);
  }, [open]);

  useEffect(() => {
    if (open && focusIdx >= 0 && scrollByKeyboardRef.current) {
      scrollByKeyboardRef.current = false;
      rootRef.current?.querySelectorAll<HTMLElement>('[role="option"]')[focusIdx]?.scrollIntoView({ block: 'nearest' });
    }
  }, [focusIdx, open]);

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!open) {
      if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && options.length > 0) {
        event.preventDefault();
        const cur = options.findIndex((o) => o.value === value);
        scrollByKeyboardRef.current = true;
        setFocusIdx(cur >= 0 ? cur : 0);
        setOpen(true);
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === 'Tab') {
      setOpen(false);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      scrollByKeyboardRef.current = true;
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      setFocusIdx((index) => options.length ? (index + direction + options.length) % options.length : -1);
    } else if ((event.key === 'Home' || event.key === 'End') && options.length) {
      event.preventDefault();
      event.stopPropagation();
      scrollByKeyboardRef.current = true;
      setFocusIdx(event.key === 'Home' ? 0 : options.length - 1);
    } else if ((event.key === 'Enter' || event.key === ' ') && focusIdx >= 0 && options[focusIdx]) {
      event.preventDefault();
      event.stopPropagation();
      onChange(options[focusIdx].value);
      setOpen(false);
    }
  }

  const current = options.find((o) => o.value === value);

  return (
    <div ref={rootRef} className={cn('relative', className)} onKeyDown={handleKeyDown}>
      <button
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && options[focusIdx] ? `${listId}-option-${focusIdx}` : undefined}
        onClick={() => {
          if (!open) {
            const selectedIndex = options.findIndex((option) => option.value === value);
            setFocusIdx(selectedIndex >= 0 ? selectedIndex : 0);
          }
          setOpen((previous) => !previous);
        }}
        className={cn(
          'flex w-full items-center justify-between gap-2 rounded-lg border text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#6c8cd5] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--wb-surface)]',
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-[13px]',
          open
            ? 'border-[#6c8cd5] bg-[var(--wb-surface)] text-[hsl(var(--foreground))]'
            : 'border-[var(--wb-border-strong)] bg-[var(--wb-surface)] text-[hsl(var(--foreground))] hover:border-[#6c8cd5]/70',
        )}
      >
        <span className={cn('truncate', !current && 'text-zinc-500')}>
          {current ? current.label : placeholder}
        </span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-150', open && 'rotate-180 text-[#6c8cd5]')} />
      </button>

      {open && (
        <div
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          className="wb-select-pop wb-scroll absolute left-0 right-0 top-[calc(100%+6px)] z-50 max-h-64 overflow-y-auto rounded-xl border border-[var(--wb-border)] bg-[var(--wb-popup)] p-1.5 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.8)]"
        >
          {options.length === 0 ? (
            <p className="px-3 py-2 text-xs text-zinc-500">Нет доступных вариантов</p>
          ) : (
            options.map((opt, idx) => {
              const active = opt.value === value;
              const focused = idx === focusIdx;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  id={`${listId}-option-${idx}`}
                  tabIndex={-1}
                  aria-selected={active}
                  onMouseEnter={() => {
                    scrollByKeyboardRef.current = false;
                    setFocusIdx(idx);
                  }}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors',
                    active || focused
                      ? 'bg-[var(--wb-hover)] text-[hsl(var(--foreground))] font-medium'
                      : 'text-[hsl(var(--foreground))] hover:bg-[var(--wb-hover)]',
                  )}
                >
                  <div className="min-w-0">
                    <p className="truncate">{opt.label}</p>
                    {opt.hint && <p className="truncate text-[11px] text-zinc-500">{opt.hint}</p>}
                  </div>
                  {active && <Check className="h-3.5 w-3.5 shrink-0 text-[#6c8cd5]" />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

export function Badge({ value, className }: { value: string; className?: string }) {
  const statusMap: Record<string, string> = {
    READY: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400',
    OK: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400',
    SUCCESS: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400',
    OPEN: 'border-white/[0.12] bg-[#27272c] text-zinc-200',
    IN_PROGRESS: 'border-white/[0.12] bg-[#27272c] text-zinc-200',
    DISABLED: 'border-white/[0.06] bg-white/[0.03] text-zinc-500',
    ERROR: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
    CLOSED: 'border-white/[0.08] bg-[#202024] text-zinc-400',
  };

  return (
    <span
      data-status={value}
      className={cn(
        'status-badge inline-flex items-center rounded-md border border-white/[0.09] bg-[#202024] px-2 py-0.5 font-mono text-[10px] font-medium text-zinc-300',
        statusMap[value],
        className,
      )}
    >
      {value.replaceAll('_', ' ')}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: string }) {
  const colors: Record<string, string> = {
    CRITICAL: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
    HIGH: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
    MEDIUM: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    LOW: 'border-zinc-500/40 bg-zinc-500/15 text-zinc-200',
    INFO: 'border-white/[0.09] bg-[#202024] text-zinc-300',
  };
  return <Badge value={severity} className={colors[severity]} />;
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="glass-panel flex min-h-56 flex-col items-center justify-center px-6 py-10 text-center">
      <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--wb-border)] bg-[var(--wb-elevated)] text-[hsl(var(--muted-foreground))]">
        <Inbox aria-hidden="true" strokeWidth={1.6} className="h-5 w-5" />
      </div>
      <h2 className="text-base font-semibold text-[hsl(var(--foreground))]">{title}</h2>
      <p className="mt-1.5 max-w-md text-xs leading-6 text-[hsl(var(--muted-foreground))]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function QueryError({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  const apiError = error instanceof ApiError ? error : null;
  return (
    <div role="alert" className="query-error rounded-xl border p-4 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 font-semibold"><AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0" />Не удалось загрузить данные</p>
          <p className="query-error-detail mt-1.5 break-words leading-5">{error.message}</p>
          {apiError && (
            <p className="query-error-detail mt-2 break-all font-mono text-[10px]">
              {apiError.code}
              {apiError.correlationId ? ` · ${apiError.correlationId}` : ''}
            </p>
          )}
        </div>
        {onRetry && (
          <Button variant="ghost" onClick={onRetry} className="query-error-retry shrink-0 px-3 py-1.5 text-xs">
            Повторить
          </Button>
        )}
      </div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-xl bg-[var(--wb-elevated)]', className)} />;
}
