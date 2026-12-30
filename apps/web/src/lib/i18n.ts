'use client';

import { useEffect, useState } from 'react';
import { loadUiPrefs, type UiPrefs } from '@/components/dashboard/settings-modal';

export type UiLang = UiPrefs['lang']; // 'RU' | 'UA' | 'EN'

export function useUiLang(): UiLang {
  // SSR-safe default ('RU'), synced with localStorage on mount to prevent hydration mismatches
  const [lang, setLang] = useState<UiLang>('RU');

  useEffect(() => {
    const sync = () => {
      const next = loadUiPrefs().lang;
      setLang(next);
      if (typeof document !== 'undefined') {
        document.documentElement.lang = next === 'UA' ? 'uk' : next === 'EN' ? 'en' : 'ru';
      }
    };
    sync();
    window.addEventListener('osint:prefs-changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('osint:prefs-changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return lang;
}

export const UI_COPY: Record<
  UiLang,
  {
    navHome: string;
    navBoards: string;
    navSearch: string;
    navEntities: string;
    navAlerts: string;
    navImport: string;
    navLogs: string;
    navProviders: string;
    searchBoards: string;
    favorites: string;
    favoritesEmpty: string;
    folders: string;
    newFolder: string;
    boards: string;
    profileAndSettings: string;
    hello: string;
    createBoard: string;
    caseActivity: string;
    openLogs: string;
    noActivity: string;
    openBoards: string;
    counter: string;
    tabEntities: string;
    tabFindings: string;
    tabEvidence: string;
    tabAlerts: string;
    onBoards: string;
    recentBoards: string;
    openAll: string;
  }
> = {
  RU: {
    navHome: 'Главная',
    navBoards: 'Мои доски',
    navSearch: 'Поиск / OSINT',
    navEntities: 'Реестр сущностей',
    navAlerts: 'Алерты и Watchlist',
    navImport: 'Импорт',
    navLogs: 'Журнал аудита',
    navProviders: 'Провайдеры',
    searchBoards: 'Поиск досок',
    favorites: 'Избранное',
    favoritesEmpty: 'Отметьте доску звёздочкой — она появится здесь',
    folders: 'Папки',
    newFolder: 'Новая папка',
    boards: 'Доски',
    profileAndSettings: 'Профиль и настройки',
    hello: 'Привет',
    createBoard: 'Создать доску',
    caseActivity: 'Активность по кейсам',
    openLogs: 'Открыть журнал',
    noActivity: 'Пока нет событий активности.',
    openBoards: 'Открыть доски',
    counter: 'Счётчик',
    tabEntities: 'Карточки',
    tabFindings: 'Находки',
    tabEvidence: 'Файлы',
    tabAlerts: 'Алерты',
    onBoards: 'Что на досках',
    recentBoards: 'Недавние доски',
    openAll: 'Открыть все',
  },
  UA: {
    navHome: 'Головна',
    navBoards: 'Мої дошки',
    navSearch: 'Пошук / OSINT',
    navEntities: 'Реєстр сутностей',
    navAlerts: 'Алерти та Watchlist',
    navImport: 'Імпорт',
    navLogs: 'Журнал аудиту',
    navProviders: 'Провайдери',
    searchBoards: 'Пошук дошок',
    favorites: 'Обране',
    favoritesEmpty: 'Позначте дошку зірочкою — вона з’явиться тут',
    folders: 'Папки',
    newFolder: 'Нова папка',
    boards: 'Дошки',
    profileAndSettings: 'Профіль і налаштування',
    hello: 'Вітаю',
    createBoard: 'Створити дошку',
    caseActivity: 'Активність по кейсах',
    openLogs: 'Відкрити журнал',
    noActivity: 'Поки немає подій активності.',
    openBoards: 'Відкрити дошки',
    counter: 'Лічильник',
    tabEntities: 'Картки',
    tabFindings: 'Знахідки',
    tabEvidence: 'Файли',
    tabAlerts: 'Алерти',
    onBoards: 'Що на дошках',
    recentBoards: 'Нещодавні дошки',
    openAll: 'Відкрити всі',
  },
  EN: {
    navHome: 'Home',
    navBoards: 'My Boards',
    navSearch: 'Search / OSINT',
    navEntities: 'Entity Registry',
    navAlerts: 'Alerts & Watchlist',
    navImport: 'Import',
    navLogs: 'Audit Log',
    navProviders: 'Providers',
    searchBoards: 'Search boards',
    favorites: 'Favorites',
    favoritesEmpty: 'Star a board to pin it here',
    folders: 'Folders',
    newFolder: 'New folder',
    boards: 'Boards',
    profileAndSettings: 'Profile & Settings',
    hello: 'Welcome',
    createBoard: 'New board',
    caseActivity: 'Case Activity',
    openLogs: 'Open log',
    noActivity: 'No activity events yet.',
    openBoards: 'Open boards',
    counter: 'Counter',
    tabEntities: 'Cards',
    tabFindings: 'Findings',
    tabEvidence: 'Files',
    tabAlerts: 'Alerts',
    onBoards: 'On Boards',
    recentBoards: 'Recent Boards',
    openAll: 'View all',
  },
};
