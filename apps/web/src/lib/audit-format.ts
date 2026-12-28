export type AuditCategory = 'Функция' | 'Сервис' | 'Доска' | 'AI' | 'Крипто' | 'Мониторинг' | 'Безопасность' | 'Файл';

export interface FormattedAuditEvent {
  title: string;
  category: AuditCategory;
  badgeClass: string;
  detail: string;
}

const ACTION_CATALOG: Record<
  string,
  { title: string; category: AuditCategory; badgeClass: string }
> = {
  'investigation.create': {
    title: 'Создана новая доска',
    category: 'Доска',
    badgeClass: 'border-[#6c8cd5]/35 bg-[#6c8cd5]/15 text-[#bacaee]',
  },
  'investigation.update': {
    title: 'Обновлены параметры доски',
    category: 'Доска',
    badgeClass: 'border-[#6c8cd5]/35 bg-[#6c8cd5]/15 text-[#bacaee]',
  },
  'investigation.delete': {
    title: 'Удалена доска',
    category: 'Доска',
    badgeClass: 'border-rose-500/35 bg-rose-500/15 text-rose-300',
  },
  'investigation.pivot_playbook': {
    title: 'Запущен Pivot-анализ графа',
    category: 'Функция',
    badgeClass: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
  },
  'graph.save': {
    title: 'Сохранена раскладка доски',
    category: 'Доска',
    badgeClass: 'border-zinc-500/35 bg-zinc-500/15 text-zinc-300',
  },
  'graph.cleanup': {
    title: 'Выполнена авто-очистка мусора доски и БД',
    category: 'Доска',
    badgeClass: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  },
  'entity.attach': {
    title: 'Добавлен индикатор на доску',
    category: 'Функция',
    badgeClass: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  },
  'entity.detach': {
    title: 'Индикатор снят с доски',
    category: 'Функция',
    badgeClass: 'border-zinc-500/35 bg-zinc-500/15 text-zinc-300',
  },
  'enrichment.request': {
    title: 'Запуск OSINT-проверки провайдерами',
    category: 'Сервис',
    badgeClass: 'border-sky-500/35 bg-sky-500/15 text-sky-300',
  },
  'crypto.trace': {
    title: 'Трассировка криптопереводов',
    category: 'Крипто',
    badgeClass: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  },
  'playbook.run': {
    title: 'Запущен OSINT-плейбук',
    category: 'Функция',
    badgeClass: 'border-violet-500/35 bg-violet-500/15 text-violet-300',
  },
  'correlate.hidden': {
    title: 'Поиск скрытых связей графа',
    category: 'Сервис',
    badgeClass: 'border-violet-500/35 bg-violet-500/15 text-violet-300',
  },
  'ai.analyze': {
    title: 'AI-разбор расследования',
    category: 'AI',
    badgeClass: 'border-indigo-500/35 bg-indigo-500/15 text-indigo-300',
  },
  'ai.agent': {
    title: 'Автономный запрос Gemini AI',
    category: 'AI',
    badgeClass: 'border-indigo-500/35 bg-indigo-500/15 text-indigo-300',
  },
  'evidence.upload': {
    title: 'Загружен файл улики',
    category: 'Файл',
    badgeClass: 'border-cyan-500/35 bg-cyan-500/15 text-cyan-300',
  },
  'evidence.analyze': {
    title: 'Извлечение метаданных файла (EXIF/PDF)',
    category: 'Файл',
    badgeClass: 'border-cyan-500/35 bg-cyan-500/15 text-cyan-300',
  },
  'watchlist.create': {
    title: 'Создано правило мониторинга',
    category: 'Мониторинг',
    badgeClass: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
  },
  'watchlist.delete': {
    title: 'Удалено правило мониторинга',
    category: 'Мониторинг',
    badgeClass: 'border-zinc-500/35 bg-zinc-500/15 text-zinc-300',
  },
  'auth.login': {
    title: 'Вход в аккаунт',
    category: 'Безопасность',
    badgeClass: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  },
  'auth.logout': {
    title: 'Выход из системы',
    category: 'Безопасность',
    badgeClass: 'border-zinc-500/35 bg-zinc-500/15 text-zinc-300',
  },
  'auth.register': {
    title: 'Регистрация пользователя',
    category: 'Безопасность',
    badgeClass: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  },
};

const TARGET_TYPE_RU: Record<string, string> = {
  Investigation: 'Доска',
  Entity: 'Карточка',
  Evidence: 'Улика',
  Watchlist: 'Мониторинг',
  Alert: 'Алерт',
  User: 'Пользователь',
};

export function formatAuditEvent(record: {
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  metadata?: Record<string, unknown> | null;
}): FormattedAuditEvent {
  const key = (record.action || '').trim().toLowerCase();
  const entry = ACTION_CATALOG[key] ?? {
    title: record.action.replaceAll(/[._]/g, ' '),
    category: 'Сервис' as AuditCategory,
    badgeClass: 'border-white/15 bg-white/[0.06] text-zinc-200',
  };

  const meta = (record.metadata ?? {}) as Record<string, unknown>;
  const parts: string[] = [];

  if (typeof meta.kind === 'string' && typeof meta.value === 'string') {
    parts.push(`${meta.kind}: ${meta.value}`);
  } else if (typeof meta.address === 'string') {
    parts.push(
      `${typeof meta.chain === 'string' ? `${meta.chain} · ` : ''}${meta.address}${
        typeof meta.nodesAdded === 'number' ? ` (+${meta.nodesAdded} узлов)` : ''
      }`,
    );
  } else if (typeof meta.title === 'string') {
    parts.push(meta.title);
  } else if (typeof meta.model === 'string') {
    parts.push(`Модель: ${meta.model}`);
  } else if (typeof meta.provider === 'string') {
    parts.push(`Провайдер: ${meta.provider}`);
  }

  if (parts.length === 0) {
    const tLabel = record.targetType ? (TARGET_TYPE_RU[record.targetType] ?? record.targetType) : '';
    const shortId = record.targetId ? `#${record.targetId.slice(0, 8)}` : '';
    if (tLabel || shortId) parts.push([tLabel, shortId].filter(Boolean).join(' · '));
  }

  return {
    title: entry.title,
    category: entry.category,
    badgeClass: entry.badgeClass,
    detail: parts.join(' · '),
  };
}
