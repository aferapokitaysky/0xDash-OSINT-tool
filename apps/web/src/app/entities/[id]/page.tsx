'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useParams, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, ExternalLink, RefreshCw } from 'lucide-react';
import { api } from '@/lib/api';
import { safeHttpUrl } from '@/lib/utils';
import { useEnrichmentUpdates } from '@/lib/realtime';
import {
  Badge,
  Button,
  EmptyState,
  GlassSelect,
  QueryError,
  SeverityBadge,
  Skeleton,
} from '@/components/ui/primitives';
import { extractEntityFactBlocks } from '@/components/whiteboard/osint-fact-blocks';
import {
  extractBoardConnections,
  extractDossierProfiles,
  extractWalletAssets,
  type BoardConnection,
} from './dossier-data';
import { applyUiPrefs, loadUiPrefs } from '@/components/dashboard/settings-modal';
import { CryptoLogo, resolveNodeCryptoNetworks } from '@/components/whiteboard/crypto-badge';
import { SiteFavicon, extractSiteMeta } from '@/components/whiteboard/site-favicon';
import { WalletHistorySection } from './wallet-history-section';

type Language = 'ru' | 'uk' | 'en';
const copy = {
  ru: {
    dossier: 'Досье',
    language: 'Язык досье',
    print: 'Сохранить в PDF',
    printDetails: 'Включить ответы источников в PDF',
    refresh: 'Проверить снова',
    noCache: 'Обновить без кэша',
    running: 'Проверка',
    risk: 'Оценка риска',
    checked: 'Последняя проверка',
    never: 'Ещё не проводилась',
    overview: 'Сведения',
    profiles: 'Профили и упоминания',
    profilesHint: 'Возможные совпадения. Принадлежность объекту необходимо проверить.',
    findings: 'Находки',
    relations: 'Связи',
    board: 'Связи и заметки доски',
    manual: 'Связь на доске',
    boardError: 'Не удалось загрузить связи доски.',
    assets: 'Активы кошелька',
    assetsHint: 'Список получен из ответа провайдера и может быть неполным.',
    sources: 'Источники и результаты',
    raw: 'Исходный ответ',
    empty: 'Данных пока нет',
    noFindings: 'Сигналов пока нет',
    noRelations: 'Связей пока нет',
    noResults: 'Проверки ещё не выполнялись',
    source: 'Источник',
    confidence: 'Уверенность',
    notes: 'Заметки',
    unavailable: 'Сущность недоступна',
    unavailableHelp: 'Возможно, запись удалена или к ней нет доступа.',
    open: 'Открыть источник',
    all: 'Все разделы',
    section: 'Раздел',
    printHint: 'В окне печати выберите сохранение в PDF.',
  },
  uk: {
    dossier: 'Досьє',
    language: 'Мова досьє',
    print: 'Зберегти в PDF',
    printDetails: 'Додати відповіді джерел до PDF',
    refresh: 'Перевірити знову',
    noCache: 'Оновити без кешу',
    running: 'Перевірка',
    risk: 'Оцінка ризику',
    checked: 'Остання перевірка',
    never: 'Ще не проводилася',
    overview: 'Відомості',
    profiles: 'Профілі та згадки',
    profilesHint: 'Можливі збіги. Належність об’єкту потрібно перевірити.',
    findings: 'Знахідки',
    relations: 'Зв’язки',
    board: 'Зв’язки та нотатки дошки',
    manual: 'Зв’язок на дошці',
    boardError: 'Не вдалося завантажити зв’язки дошки.',
    assets: 'Активи гаманця',
    assetsHint: 'Список отримано з відповіді провайдера і він може бути неповним.',
    sources: 'Джерела та результати',
    raw: 'Початкова відповідь',
    empty: 'Даних поки немає',
    noFindings: 'Сигналів поки немає',
    noRelations: 'Зв’язків поки немає',
    noResults: 'Перевірки ще не виконувалися',
    source: 'Джерело',
    confidence: 'Впевненість',
    notes: 'Нотатки',
    unavailable: 'Об’єкт недоступний',
    unavailableHelp: 'Можливо, запис видалено або доступ до нього відсутній.',
    open: 'Відкрити джерело',
    all: 'Усі розділи',
    section: 'Розділ',
    printHint: 'У вікні друку виберіть збереження в PDF.',
  },
  en: {
    dossier: 'Dossier',
    language: 'Dossier language',
    print: 'Save as PDF',
    printDetails: 'Include source responses in PDF',
    refresh: 'Run again',
    noCache: 'Refresh without cache',
    running: 'Checking',
    risk: 'Risk score',
    checked: 'Last checked',
    never: 'Not checked yet',
    overview: 'Information',
    profiles: 'Profiles and mentions',
    profilesHint: 'Possible matches. Verify that each result belongs to this subject.',
    findings: 'Findings',
    relations: 'Connections',
    board: 'Board connections and notes',
    manual: 'Board connection',
    boardError: 'Could not load board connections.',
    assets: 'Wallet assets',
    assetsHint: 'The provider’s list may be incomplete.',
    sources: 'Sources and results',
    raw: 'Raw response',
    empty: 'No information yet',
    noFindings: 'No signals yet',
    noRelations: 'No connections yet',
    noResults: 'No checks have been run',
    source: 'Source',
    confidence: 'Confidence',
    notes: 'Notes',
    unavailable: 'Entity unavailable',
    unavailableHelp: 'The record may have been deleted or you may not have access.',
    open: 'Open source',
    all: 'All sections',
    section: 'Section',
    printHint: 'Choose save as PDF in the print dialog.',
  },
} as const;

const categoryNames: Record<string, [string, string, string]> = {
  ports: ['Порты и службы', 'Порти та служби', 'Ports and services'],
  stack: ['Технологии', 'Технології', 'Technology'],
  ssl: ['Сертификаты', 'Сертифікати', 'Certificates'],
  dns: ['DNS', 'DNS', 'DNS'],
  threats: ['Угрозы', 'Загрози', 'Threats'],
  archive: ['Архив и адреса', 'Архів та адреси', 'Archive and endpoints'],
  phone: ['Телефон', 'Телефон', 'Phone'],
  messengers: ['Мессенджеры', 'Месенджери', 'Messengers'],
  socials: ['Соцсети', 'Соцмережі', 'Social networks'],
  crypto: ['Криптовалюты', 'Криптовалюти', 'Cryptocurrency'],
  email: ['Почта', 'Пошта', 'Email'],
  corp: ['Реестры', 'Реєстри', 'Registries'],
};

const factLabels: Record<string, [string, string]> = {
  'Веб-сервер': ['Вебсервер', 'Web server'],
  Платформа: ['Платформа', 'Platform'],
  Издатель: ['Видавець', 'Issuer'],
  'Действует до': ['Дійсний до', 'Valid until'],
  Подсеть: ['Підмережа', 'Subnet'],
  Локация: ['Місце', 'Location'],
  Провайдер: ['Провайдер', 'Provider'],
  Утечки: ['Витоки', 'Breaches'],
  Стиллеры: ['Стілери', 'Stealers'],
  'Wayback снимки': ['Знімки Wayback', 'Wayback snapshots'],
  Поддомены: ['Піддомени', 'Subdomains'],
  Страна: ['Країна', 'Country'],
  'Часовой пояс': ['Часовий пояс', 'Time zone'],
  Оператор: ['Оператор', 'Carrier'],
  'Веб-упоминания': ['Згадки в інтернеті', 'Web mentions'],
  'Caller ID / Отзывы': ['Caller ID / Відгуки', 'Caller ID / Reviews'],
  'Тип Telegram': ['Тип Telegram', 'Telegram type'],
  Подписчики: ['Підписники', 'Followers'],
  Верификация: ['Верифікація', 'Verification'],
  Сеть: ['Мережа', 'Network'],
  'Активные сети': ['Активні мережі', 'Active networks'],
  'Баланс USD': ['Баланс USD', 'USD balance'],
  Баланс: ['Баланс', 'Balance'],
  Транзакции: ['Транзакції', 'Transactions'],
  'Смарт-контракт': ['Смартконтракт', 'Smart contract'],
  'Крипто-санкции': ['Криптосанкції', 'Crypto sanctions'],
  'AML риск': ['AML ризик', 'AML risk'],
  'SMTP проверка': ['Перевірка SMTP', 'SMTP check'],
  'Тип почты': ['Тип пошти', 'Email type'],
  'PGP ключи': ['Ключі PGP', 'PGP keys'],
  'Юр. название': ['Юридична назва', 'Legal name'],
  Юрисдикция: ['Юрисдикція', 'Jurisdiction'],
  Статус: ['Статус', 'Status'],
  'Отрасль (SIC)': ['Галузь (SIC)', 'Industry (SIC)'],
  Транслитерация: ['Транслітерація', 'Transliteration'],
  'Санкции (OpenSanctions)': ['Санкції (OpenSanctions)', 'Sanctions (OpenSanctions)'],
  'BGP префиксы': ['Префікси BGP', 'BGP prefixes'],
  'Точки обмена (IX)': ['Точки обміну (IX)', 'Internet exchanges (IX)'],
  Технологии: ['Технології', 'Technologies'],
  Трекеры: ['Трекери', 'Trackers'],
  'Нет заголовков': ['Відсутні заголовки', 'Missing headers'],
  'Тип сети': ['Тип мережі', 'Network type'],
};

function localizedFact(value: string, language: Language, label = false): string {
  if (language === 'ru') return value;
  if (label && factLabels[value]) return factLabels[value][language === 'uk' ? 0 : 1];
  return value.replace(/^найдено (\d+)$/, language === 'uk' ? 'знайдено $1' : '$1 found');
}

function findingTitle(title: string, severity: string, source: string, language: Language): string {
  if (title === `${severity} signal from ${source}`) {
    return language === 'uk'
      ? 'Результат перевірки'
      : language === 'en'
        ? 'Check result'
        : 'Результат проверки';
  }
  return title;
}

function findingDescription(description: string, language: Language): string {
  const match = /^Found (\d+) public profile\(s\): (.+)$/.exec(description);
  if (!match || language === 'en') return description;
  return language === 'uk'
    ? `Знайдено публічних профілів: ${match[1]}. ${match[2]}`
    : `Найдено публичных профилей: ${match[1]}. ${match[2]}`;
}

function relationLabel(relation: string, language: Language): string {
  const labels: Record<string, [string, string, string]> = {
    linked: ['Связано', 'Пов’язано', 'Linked'],
    note: ['Заметка', 'Нотатка', 'Note'],
    map: ['Карта', 'Мапа', 'Map'],
    email_domain: ['Домен почты', 'Домен пошти', 'Email domain'],
    email_to_username: ['Имя пользователя из почты', 'Ім’я користувача з пошти', 'Username from email'],
    email_public_phone: ['Телефон из публичных данных', 'Телефон із публічних даних', 'Phone in public data'],
    resolves_to: ['Разрешается в адрес', 'Резолвиться в адресу', 'Resolves to'],
    passive_dns_ip: ['Адрес из пассивного DNS', 'Адреса з пасивного DNS', 'Passive DNS address'],
    subdomain_of: ['Поддомен', 'Піддомен', 'Subdomain'],
    passive_subdomain: [
      'Поддомен из пассивных источников',
      'Піддомен із пасивних джерел',
      'Passive subdomain',
    ],
    mail_server: ['Почтовый сервер', 'Поштовий сервер', 'Mail server'],
    hosted_by: ['Хостинг', 'Хостинг', 'Hosted by'],
    announced_by: ['Анонс сети', 'Анонс мережі', 'Network announcement'],
    asn_holder: ['Владелец ASN', 'Власник ASN', 'ASN holder'],
    asn_org: ['Организация ASN', 'Організація ASN', 'ASN organization'],
    ens_resolves_to: ['Адрес ENS', 'Адреса ENS', 'ENS address'],
    ens_reverse_name: ['Имя ENS', 'Ім’я ENS', 'ENS name'],
    possible_profile: ['Возможный профиль', 'Можливий профіль', 'Possible profile'],
    carrier_operator: ['Оператор связи', 'Оператор зв’язку', 'Carrier'],
    phone_linked_email: ['Связанная почта', 'Пов’язана пошта', 'Associated email'],
    phone_linked_username: [
      'Связанное имя пользователя',
      'Пов’язане ім’я користувача',
      'Associated username',
    ],
    corporate_registry_match: ['Совпадение в реестре', 'Збіг у реєстрі', 'Registry match'],
    sanctions_alias: ['Имя из санкционного источника', 'Ім’я із санкційного джерела', 'Sanctions alias'],
    orcid_affiliation: [
      'Организация в профиле ORCID',
      'Організація у профілі ORCID',
      'Organization in ORCID profile',
    ],
    academic_affiliation: ['Академическая организация', 'Академічна організація', 'Academic affiliation'],
    orcid_person: ['Имя в ORCID', 'Ім’я в ORCID', 'ORCID name'],
    orcid_email: ['Почта в ORCID', 'Пошта в ORCID', 'ORCID email'],
    github_fullname_match: ['Совпадение имени в GitHub', 'Збіг імені в GitHub', 'GitHub name match'],
    profile_github: ['Профиль GitHub', 'Профіль GitHub', 'GitHub profile'],
    wikipedia_bio: ['Страница Wikipedia', 'Сторінка Wikipedia', 'Wikipedia page'],
    profile_bio_email: ['Почта из профиля', 'Пошта з профілю', 'Email from profile'],
    profile_bio_wallet: ['Кошелёк из профиля', 'Гаманець із профілю', 'Wallet from profile'],
    profile_bio_domain: ['Домен из профиля', 'Домен із профілю', 'Domain from profile'],
  };
  return (
    labels[relation]?.[language === 'ru' ? 0 : language === 'uk' ? 1 : 2] ?? relation.replaceAll('_', ' ')
  );
}

const panel = 'rounded-xl border border-white/[0.08] bg-[#17171a] p-5 sm:p-6';
const muted = 'text-sm leading-6 text-zinc-400';

function BoardConnectionIcon({ connection }: { connection: BoardConnection }) {
  if (connection.targetKind === 'CRYPTO_WALLET') {
    const network = resolveNodeCryptoNetworks(connection.label).primary;
    return network ? <CryptoLogo network={network.id} size={18} /> : null;
  }
  const site = connection.targetKind && extractSiteMeta(connection.targetKind, connection.label);
  return site ? <SiteFavicon hostname={site.hostname} size={18} loading="eager" /> : null;
}

function boardConnectionGroup(connection: BoardConnection): string {
  if (connection.targetType !== 'entity') return 'materials';
  if (connection.targetKind === 'CRYPTO_WALLET') return 'wallets';
  if (connection.targetKind === 'PERSON' || connection.targetKind === 'COMPANY') return 'people';
  if (connection.targetKind === 'EMAIL' || connection.targetKind === 'PHONE') return 'contacts';
  if (connection.targetKind === 'SOCIAL_PROFILE' || connection.targetKind === 'USERNAME') return 'socials';
  if (connection.targetKind === 'URL' && extractSiteMeta('URL', connection.label)?.brand) return 'socials';
  return 'other';
}

const boardGroupNames: Record<string, [string, string, string]> = {
  people: ['Люди и организации', 'Люди та організації', 'People and organizations'],
  contacts: ['Контакты', 'Контакти', 'Contacts'],
  socials: ['Профили и аккаунты', 'Профілі та акаунти', 'Profiles and accounts'],
  wallets: ['Кошельки', 'Гаманці', 'Wallets'],
  other: ['Сайты и другие объекты', 'Сайти та інші об’єкти', 'Websites and other entities'],
  materials: ['Заметки, карты и отчёты', 'Нотатки, мапи та звіти', 'Notes, maps and reports'],
};

function ResultFields({ value, depth = 0 }: { value: unknown; depth?: number }) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'object') {
    const text = String(value);
    const url = safeHttpUrl(text);
    return (
      <span className="break-words">
        {url ? (
          <a href={url} target="_blank" rel="noopener noreferrer" className="text-blue-300 underline">
            {text}
          </a>
        ) : (
          text
        )}
      </span>
    );
  }
  if (depth >= 5) return <span className="break-all">{JSON.stringify(value)}</span>;
  const entries = Object.entries(value).filter(
    ([, child]) =>
      child !== null && child !== undefined && child !== '' && (!Array.isArray(child) || child.length),
  );
  if (!entries.length) return null;
  return (
    <dl className="space-y-2 border-l border-white/10 pl-3">
      {entries.map(([key, child]) => (
        <div key={key}>
          <dt className="text-xs text-zinc-500">
            {Array.isArray(value) ? `#${Number(key) + 1}` : key.replaceAll('_', ' ')}
          </dt>
          <dd className="mt-1 text-sm text-zinc-300">
            <ResultFields value={child} depth={depth + 1} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default function EntityDossierPage() {
  const { id } = useParams<{ id: string }>();
  const investigationId = useSearchParams().get('investigation');
  const queryClient = useQueryClient();
  const [language, setLanguage] = useState<Language>('ru');
  const [section, setSection] = useState('all');
  const [forceRefresh, setForceRefresh] = useState(false);
  const [includeSourceDetails, setIncludeSourceDetails] = useState(true);
  useEffect(() => {
    const syncLanguage = () => {
      const value = loadUiPrefs().lang;
      setLanguage(value === 'UA' ? 'uk' : value === 'EN' ? 'en' : 'ru');
    };
    syncLanguage();
    window.addEventListener('osint:prefs-changed', syncLanguage);
    window.addEventListener('storage', syncLanguage);
    return () => {
      window.removeEventListener('osint:prefs-changed', syncLanguage);
      window.removeEventListener('storage', syncLanguage);
    };
  }, []);
  const t = copy[language];
  const dossier = useQuery({ queryKey: ['entity', id], queryFn: () => api.entity(id) });
  const board = useQuery({
    queryKey: ['graph', investigationId],
    queryFn: () => api.graph(investigationId!),
    enabled: Boolean(investigationId),
  });
  const providers = useQuery({ queryKey: ['providers'], queryFn: api.providers, staleTime: 60_000 });
  const providerName = (name: string) =>
    providers.data?.find((provider) => provider.name === name)?.displayName || name;
  const { updates } = useEnrichmentUpdates(id, {
    onProviderCompleted: () => {
      void queryClient.invalidateQueries({ queryKey: ['entity', id] });
    },
    onCompleted: () => {
      void queryClient.invalidateQueries({ queryKey: ['entity', id] });
    },
  });
  const enrich = useMutation({
    mutationFn: () => api.enrich(id, undefined, forceRefresh),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['entity', id] });
    },
  });
  const data = dossier.data;
  const boardConnections = useMemo(
    () => (board.data ? extractBoardConnections(board.data, id) : []),
    [board.data, id],
  );
  const profiles = useMemo(() => extractDossierProfiles(data?.results ?? []), [data?.results]);
  const walletAssets = useMemo(() => extractWalletAssets(data?.results ?? []), [data?.results]);
  const blocks = useMemo(
    () =>
      data
        ? extractEntityFactBlocks(
            { id: data.entity.id, label: data.entity.value, kind: data.entity.kind, results: data.results },
            new Set(),
          )
        : [],
    [data],
  );
  const blockSources = useMemo(() => {
    const sources = new Map<string, Set<string>>();
    if (!data) return sources;
    for (const result of data.results) {
      const resultBlocks = extractEntityFactBlocks(
        { id: data.entity.id, label: data.entity.value, kind: data.entity.kind, results: [result] },
        new Set(),
      );
      for (const block of resultBlocks) {
        const names = sources.get(block.categoryKey) ?? new Set<string>();
        names.add(result.provider);
        sources.set(block.categoryKey, names);
      }
    }
    return sources;
  }, [data]);
  const completed = new Set(
    updates
      .filter((u) => Boolean(u.completedAt) || ['completed', 'partial', 'failed'].includes(u.status ?? ''))
      .map((u) => u.jobId),
  );
  const progress = [...updates]
    .reverse()
    .find((u) => typeof u.completed === 'number' && typeof u.total === 'number');
  const running = Boolean(
    progress && !completed.has(progress.jobId) && progress.completed! < progress.total!,
  );
  const date = (value?: string) =>
    value && !Number.isNaN(Date.parse(value)) ? new Date(value).toLocaleString(language) : t.never;
  const visible = (name: string) => section === 'all' || section === name;
  const showProfiles =
    profiles.length > 0 ||
    ['PERSON', 'USERNAME', 'PHONE', 'SOCIAL_PROFILE'].includes(data?.entity.kind ?? '');
  const options = [
    'all',
    'overview',
    ...(data?.entity.kind === 'CRYPTO_WALLET' ? ['assets' as const] : []),
    ...(showProfiles ? ['profiles' as const] : []),
    'findings',
    'relations',
    ...(investigationId ? ['board' as const] : []),
    'sources',
  ] as const;

  if (dossier.isLoading)
    return (
      <div className="mx-auto max-w-6xl space-y-5">
        <Skeleton className="h-32" />
        <Skeleton className="h-80" />
      </div>
    );
  if (dossier.isError) return <QueryError error={dossier.error} onRetry={() => void dossier.refetch()} />;
  if (!data) return <EmptyState title={t.unavailable} description={t.unavailableHelp} />;
  const site = extractSiteMeta(data.entity.kind, data.entity.value);

  return (
    <main id="entity-dossier" className="mx-auto max-w-6xl space-y-5 pb-12">
      <style>{`
        @media print {
          @page { size: A4; margin: 10mm; background: #101116; }
          html, body { background: #101116 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; margin: 0 !important; padding: 0 !important; }
          body aside, body > div > button, body main > header { display: none !important; }
          body main { padding: 0 !important; margin: 0 !important; }
          body main > div { padding: 0 !important; margin: 0 !important; }
          #entity-dossier { position: static !important; width: 100% !important; max-width: none !important; padding: 0 !important; margin: 0 !important; box-sizing: border-box; color: #e8eaf1; background: #101116; font-family: inherit; }
          #entity-dossier .print-hide { display: none !important; }
          #entity-dossier .print-brand { display: flex !important; align-items: center; justify-content: space-between; margin: 0 0 8mm; padding-bottom: 4mm; border-bottom: 1px solid #353b4b; color: #aeb8d0; }
          #entity-dossier .print-section { display: block !important; margin-top: 5mm; }
          #entity-dossier header, #entity-dossier section { background: #191b22 !important; border: 1px solid #343844 !important; border-radius: 10px; padding: 5mm !important; }
          #entity-dossier header { border-left: 3px solid #7c9de8 !important; break-inside: avoid; }
          #entity-dossier article { background: #14161c !important; border-color: #363a46 !important; break-inside: avoid; }
          #entity-dossier h1 { color: #fff !important; font-size: 20pt; line-height: 1.2; }
          #entity-dossier h2 { color: #f5f6fb !important; font-size: 13.5pt; break-after: avoid; }
          #entity-dossier h3 { color: #e4e9f7 !important; break-after: avoid; }
          #entity-dossier p, #entity-dossier span, #entity-dossier dt, #entity-dossier dd { color: #c8cedb; }
          #entity-dossier a { color: #9cbbff !important; overflow-wrap: anywhere; }
          #entity-dossier .print-url { display: block !important; color: #9cbbff !important; }
        }
      `}</style>
      <div className="print-brand hidden">
        <Image
          src="/logo-0xdash.png"
          alt="0xDash"
          width={128}
          height={45}
          unoptimized
          priority
          className="h-9 w-auto object-contain"
        />
        <span className="text-xs uppercase tracking-widest">{t.dossier}</span>
      </div>
      <header className={panel}>
        <div className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {site && <SiteFavicon hostname={site.hostname} size={18} loading="eager" />}
              <Badge value={data.entity.kind} />
              <span className="text-xs text-zinc-500">{t.dossier}</span>
            </div>
            <h1 className="mt-3 break-words [word-break:normal] [overflow-wrap:anywhere] text-2xl font-semibold text-white sm:text-3xl">
              {data.entity.value}
            </h1>
            {data.entity.kind === 'CRYPTO_WALLET' && (
              <div className="mt-3 flex flex-wrap gap-2">
                {resolveNodeCryptoNetworks(data.entity.value, data.results).active.map((network) => (
                  <span
                    key={network.id}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-xs ${network.bgClass}`}
                  >
                    <CryptoLogo network={network.id} size={15} />
                    {network.name}
                  </span>
                ))}
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs text-zinc-400">
              <span>
                {t.risk} <b className="text-zinc-200">{data.entity.riskScore.toFixed(1)}</b>
              </span>
              <span>
                {t.checked} <b className="text-zinc-200">{date(data.entity.lastEnrichedAt)}</b>
              </span>
            </div>
          </div>
          <div className="print-hide flex flex-wrap items-center gap-2">
            <GlassSelect
              value={language}
              onChange={(value) =>
                applyUiPrefs({ ...loadUiPrefs(), lang: value === 'uk' ? 'UA' : value === 'en' ? 'EN' : 'RU' })
              }
              ariaLabel={t.language}
              compact
              options={[
                { value: 'ru', label: 'RU' },
                { value: 'uk', label: 'UA' },
                { value: 'en', label: 'EN' },
              ]}
            />
            <Button
              variant="secondary"
              title={t.printHint}
              disabled={Boolean(investigationId && board.isLoading)}
              onClick={() => window.print()}
            >
              <Download className="h-4 w-4" />
              {t.print}
            </Button>
            <Button onClick={() => enrich.mutate()} loading={enrich.isPending || running}>
              <RefreshCw className="h-4 w-4" />
              {running ? `${t.running} ${progress?.completed}/${progress?.total}` : t.refresh}
            </Button>
            <label className="flex w-full items-center gap-2 text-xs text-zinc-400 md:justify-end">
              <input
                type="checkbox"
                checked={includeSourceDetails}
                onChange={(event) => setIncludeSourceDetails(event.target.checked)}
              />
              {t.printDetails}
            </label>
            <label className="flex w-full items-center gap-2 text-xs text-zinc-400 md:justify-end">
              <input
                type="checkbox"
                checked={forceRefresh}
                onChange={(event) => setForceRefresh(event.target.checked)}
              />
              {t.noCache}
            </label>
          </div>
        </div>
      </header>
      {enrich.isError && (
        <div className="print-hide">
          <QueryError error={enrich.error} />
        </div>
      )}
      <div className="print-hide max-w-xs">
        <GlassSelect
          value={section}
          onChange={setSection}
          ariaLabel={t.section}
          options={options.map((value) => ({ value, label: t[value] }))}
        />
      </div>
      <div className="grid gap-5">
        <section className={`${panel} print-section ${visible('overview') ? '' : 'hidden'}`}>
          <h2 className="text-base font-semibold text-white">{t.overview}</h2>
          {data.notes && (
            <div className="mt-4">
              <h3 className="text-sm font-medium text-zinc-200">{t.notes}</h3>
              <p className={`${muted} mt-1 whitespace-pre-wrap`}>{data.notes}</p>
            </div>
          )}
          {blocks.length === 0 && !data.notes ? (
            <p className={`${muted} mt-4`}>{t.empty}</p>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {blocks.map((block) => (
                <article key={block.categoryKey} className="rounded-lg border border-white/[0.07] p-4">
                  <h3 className="text-sm font-medium text-zinc-100">
                    {categoryNames[block.categoryKey]?.[language === 'ru' ? 0 : language === 'uk' ? 1 : 2] ??
                      block.title}
                  </h3>
                  <p className="mt-1 text-xs text-zinc-500">
                    {t.source}{' '}
                    {Array.from(blockSources.get(block.categoryKey) ?? [])
                      .map(providerName)
                      .join(', ')}
                  </p>
                  <dl className="mt-3 space-y-2">
                    {block.items.map((item, index) => (
                      <div key={`${item.label}-${index}`}>
                        <dt className="text-xs text-zinc-500">{localizedFact(item.label, language, true)}</dt>
                        <dd className="break-words text-sm text-zinc-200">
                          {item.href && safeHttpUrl(item.href) ? (
                            <a
                              href={safeHttpUrl(item.href)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-300 underline"
                            >
                              {localizedFact(item.value, language)}
                            </a>
                          ) : (
                            localizedFact(item.value, language)
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </article>
              ))}
            </div>
          )}
        </section>
        {data.entity.kind === 'CRYPTO_WALLET' && (
          <section className={`${panel} print-section ${visible('assets') ? '' : 'hidden'}`}>
            <h2 className="text-base font-semibold text-white">
              {t.assets} <span className="text-zinc-500">{walletAssets.length}</span>
            </h2>
            <p className="mt-2 text-xs text-zinc-400">{t.assetsHint}</p>
            {walletAssets.length === 0 ? (
              <p className={`${muted} mt-4`}>{t.empty}</p>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {walletAssets.map((asset, index) => (
                  <article
                    key={`${asset.source}-${index}`}
                    className="rounded-lg border border-white/[0.07] p-4"
                  >
                    <p className="break-words text-sm font-medium text-zinc-100">{asset.value}</p>
                    <p className="mt-2 text-xs text-zinc-500">
                      {t.source} {providerName(asset.source)} · {date(asset.observedAt)}
                    </p>
                  </article>
                ))}
              </div>
            )}
            {investigationId && (
              <WalletHistorySection
                investigationId={investigationId}
                entityId={id}
                address={data.entity.value}
                language={language}
              />
            )}
          </section>
        )}
        {showProfiles && (
          <section className={`${panel} print-section ${visible('profiles') ? '' : 'hidden'}`}>
            <h2 className="text-base font-semibold text-white">
              {t.profiles} <span className="text-zinc-500">{profiles.length}</span>
            </h2>
            <p className="mt-2 text-xs leading-5 text-zinc-400">{t.profilesHint}</p>
            {profiles.length === 0 ? (
              <p className={`${muted} mt-4`}>{t.empty}</p>
            ) : (
              <div className="mt-4 space-y-3">
                {(['profile', 'mention'] as const).map(
                  (kind) =>
                    profiles.some((profile) => profile.kind === kind) && (
                      <div key={kind}>
                        <h3 className="mb-3 mt-4 text-sm font-semibold text-zinc-300">
                          {kind === 'profile'
                            ? language === 'ru'
                              ? 'Профили'
                              : language === 'uk'
                                ? 'Профілі'
                                : 'Profiles'
                            : language === 'ru'
                              ? 'Упоминания'
                              : language === 'uk'
                                ? 'Згадки'
                                : 'Mentions'}
                        </h3>
                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                          {profiles
                            .filter((profile) => profile.kind === kind)
                            .map((profile) => {
                              const safeProfileUrl = safeHttpUrl(profile.url);
                              if (!safeProfileUrl) return null;
                              return (
                                <article
                                  key={safeProfileUrl}
                                  className="rounded-lg border border-white/[0.07] p-4"
                                >
                                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                                    <SiteFavicon
                                      hostname={new URL(safeProfileUrl).hostname}
                                      size={18}
                                      loading="eager"
                                    />
                                    <a
                                      href={safeProfileUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="break-all text-sm font-medium text-blue-300 hover:underline"
                                    >
                                      {profile.name} <ExternalLink className="inline h-3 w-3" />
                                    </a>
                                    <span className="text-xs text-zinc-400">
                                      {profile.kind === 'mention'
                                        ? language === 'ru'
                                          ? 'Упоминание'
                                          : language === 'uk'
                                            ? 'Згадка'
                                            : 'Mention'
                                        : profile.platform}
                                    </span>
                                  </div>
                                  {profile.description && (
                                    <p className="mt-2 break-words text-sm text-zinc-400">
                                      {profile.description}
                                    </p>
                                  )}
                                  <p className="mt-2 text-xs text-zinc-500">
                                    {t.source} {providerName(profile.source)} · {date(profile.observedAt)}
                                  </p>
                                  <p className="print-url hidden break-all text-xs">{safeProfileUrl}</p>
                                </article>
                              );
                            })}
                        </div>
                      </div>
                    ),
                )}
              </div>
            )}
          </section>
        )}
        <section className={`${panel} print-section ${visible('findings') ? '' : 'hidden'}`}>
          <h2 className="text-base font-semibold text-white">
            {t.findings} <span className="text-zinc-500">{data.findings.length}</span>
          </h2>
          {data.findings.length === 0 ? (
            <p className={`${muted} mt-4`}>{t.noFindings}</p>
          ) : (
            <div className="mt-4 space-y-3">
              {data.findings.map((finding) => (
                <article key={finding.id} className="rounded-lg border border-white/[0.07] p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityBadge severity={finding.severity} />
                    <span className="text-xs text-zinc-500">
                      {providerName(finding.source)} · {t.confidence} {Math.round(finding.confidence * 100)}%
                    </span>
                  </div>
                  <h3 className="mt-2 text-sm font-medium text-zinc-100">
                    {findingTitle(finding.title, finding.severity, finding.source, language)}
                  </h3>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm text-zinc-400">
                    {findingDescription(finding.description, language)}
                  </p>
                  <p className="mt-2 text-xs text-zinc-500">
                    {date(finding.observedAt)}{' '}
                    {safeHttpUrl(finding.sourceUrl) && (
                      <a
                        className="text-blue-300 underline"
                        href={safeHttpUrl(finding.sourceUrl)!}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {t.open}
                      </a>
                    )}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
        <section className={`${panel} print-section ${visible('relations') ? '' : 'hidden'}`}>
          <h2 className="text-base font-semibold text-white">
            {t.relations} <span className="text-zinc-500">{data.relations.length}</span>
          </h2>
          {data.relations.length === 0 ? (
            <p className={`${muted} mt-4`}>{t.noRelations}</p>
          ) : (
            <div className="mt-4 space-y-3">
              {data.relations.map((relation) => (
                <article key={relation.id} className="border-l-2 border-white/15 pl-3">
                  <h3 className="text-sm text-zinc-200">
                    {relationLabel(relation.relation, language)}{' '}
                    <span className="text-zinc-500">{relation.source === data.entity.id ? '→' : '←'}</span>
                  </h3>
                  {relation.entity && (
                    <Link
                      className="break-all text-sm text-blue-300 hover:underline"
                      href={`/entities/${relation.entity.id}${investigationId ? `?investigation=${encodeURIComponent(investigationId)}` : ''}`}
                    >
                      {relation.entity.value}
                    </Link>
                  )}
                  <p className="mt-1 text-xs text-zinc-500">
                    {t.source} {providerName(relation.sourceName)} · {t.confidence}{' '}
                    {Math.round(relation.confidence * 100)}%
                  </p>
                  {relation.sourceName === 'person-public-intel' && (
                    <p className="mt-1 text-xs text-amber-300">{t.profilesHint}</p>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
        {investigationId && (
          <section className={`${panel} print-section ${visible('board') ? '' : 'hidden'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-white">
                {t.board} <span className="text-zinc-500">{boardConnections.length}</span>
              </h2>
              <Link
                href={`/investigations/${encodeURIComponent(investigationId)}`}
                className="print-hide text-sm text-blue-300 hover:underline"
              >
                {language === 'uk' ? 'Відкрити дошку' : language === 'en' ? 'Open board' : 'Открыть доску'}
              </Link>
            </div>
            {board.isLoading ? (
              <Skeleton className="mt-4 h-20" />
            ) : board.isError ? (
              <div className="mt-4">
                <p className="text-sm text-rose-300">{t.boardError}</p>
                <Button className="print-hide mt-2" variant="secondary" onClick={() => void board.refetch()}>
                  {language === 'uk' ? 'Повторити' : language === 'en' ? 'Retry' : 'Повторить'}
                </Button>
              </div>
            ) : boardConnections.length === 0 ? (
              <p className={`${muted} mt-4`}>{t.noRelations}</p>
            ) : (
              <div className="mt-4 space-y-5">
                {Object.keys(boardGroupNames).map(
                  (group) =>
                    boardConnections.some((connection) => boardConnectionGroup(connection) === group) && (
                      <div key={group}>
                        <h3 className="mb-3 text-sm font-semibold text-zinc-200">
                          {boardGroupNames[group][language === 'ru' ? 0 : language === 'uk' ? 1 : 2]}
                        </h3>
                        <div className="grid gap-3 sm:grid-cols-2">
                          {boardConnections
                            .filter((connection) => boardConnectionGroup(connection) === group)
                            .map((connection) => (
                              <article
                                key={connection.id}
                                className="rounded-lg border border-white/[0.07] p-4"
                              >
                                <p className="text-xs text-zinc-400">
                                  {connection.source === 'manual' || connection.source === 'board'
                                    ? t.manual
                                    : providerName(connection.source)}{' '}
                                  · {relationLabel(connection.relation, language)}{' '}
                                  {connection.direction === 'outgoing' ? '→' : '←'}
                                </p>
                                {connection.targetType === 'entity' ? (
                                  <div className="mt-2 flex items-start gap-2">
                                    <BoardConnectionIcon connection={connection} />
                                    <Link
                                      href={`/entities/${encodeURIComponent(connection.targetId)}?investigation=${encodeURIComponent(investigationId)}`}
                                      className="break-words text-sm font-medium text-blue-300 hover:underline"
                                    >
                                      {connection.label}
                                    </Link>
                                  </div>
                                ) : (
                                  <p className="mt-2 break-words text-sm font-medium text-zinc-100">
                                    {connection.targetType === 'unknown'
                                      ? language === 'uk'
                                        ? 'Картка недоступна'
                                        : language === 'en'
                                          ? 'Card unavailable'
                                          : 'Карточка недоступна'
                                      : connection.targetType === 'report'
                                        ? `${t.sources} · ${connection.label}`
                                        : connection.label || t.notes}
                                  </p>
                                )}
                                {connection.detail && (
                                  <p className="mt-2 whitespace-pre-wrap break-words text-sm text-zinc-400">
                                    {connection.detail}
                                  </p>
                                )}
                                {connection.source === 'person-public-intel' && (
                                  <p className="mt-2 text-xs text-amber-300">{t.profilesHint}</p>
                                )}
                              </article>
                            ))}
                        </div>
                      </div>
                    ),
                )}
              </div>
            )}
          </section>
        )}
        <section className={`${panel} print-section ${visible('sources') ? '' : 'hidden'}`}>
          <h2 className="text-base font-semibold text-white">
            {t.sources} <span className="text-zinc-500">{data.results.length}</span>
          </h2>
          {data.results.length === 0 ? (
            <p className={`${muted} mt-4`}>{t.noResults}</p>
          ) : (
            <div className="mt-3 divide-y divide-white/[0.07]">
              {data.results.map((result) => (
                <article key={result.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm text-zinc-200">{providerName(result.provider)}</h3>
                      <p className="mt-1 text-xs text-zinc-500">
                        {date(result.fetchedAt)} · {result.durationMs} ms
                      </p>
                    </div>
                    <Badge value={result.status} />
                  </div>
                  {result.error && <p className="mt-2 break-words text-sm text-rose-300">{result.error}</p>}
                  {result.data != null && (
                    <>
                      <details className="print-hide mt-2">
                        <summary className="cursor-pointer text-xs text-zinc-400 hover:text-white">
                          {t.overview}
                        </summary>
                        <div className="mt-3">
                          <ResultFields value={result.data} />
                        </div>
                        <details className="mt-3">
                          <summary className="cursor-pointer text-xs text-zinc-500">{t.raw}</summary>
                          <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-black/20 p-3 text-xs text-zinc-300">
                            {JSON.stringify(result.data, null, 2)}
                          </pre>
                        </details>
                      </details>
                      {includeSourceDetails && (
                        <div className="mt-3 hidden print:block">
                          <ResultFields value={result.data} />
                        </div>
                      )}
                    </>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
