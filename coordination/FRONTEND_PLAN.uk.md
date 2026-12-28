**[Русский](FRONTEND_PLAN.md) · [🇺🇦 Українська](FRONTEND_PLAN.uk.md) · [🇬🇧 English](FRONTEND_PLAN.en.md)**

# Frontend — план Codex

## Продуктова позиція

Інтерфейс має бути інструментом аналітика. На кожному екрані важливо швидко зрозуміти ситуацію, побачити джерело кожного факту, виконати дію та зберегти результат у кейсі.

## Поточний стан

- `Overview`, `Investigations` та `Intelligence` використовують статичні demo-дані.
- `Entities`, `Logs`, `Settings` — заглушки.
- Немає auth flow, API client, React Query provider, WebSocket lifecycle, loading/error/empty states.
- Навігація завжди підсвічує Overview, мобільної навігації немає.
- Граф отримує demo elements і ламає production build через некоректні Cytoscape style typings.

## P0 — основа

1. Прибрати demo-дані з production view, додати коректні loading, empty та error states.
2. Налаштувати типізований API-клієнт, React Query, оновлення токена, error boundary та сповіщення.
3. Створити оболонку застосунку з активною навігацією, мобільною панеллю, профілем/виходом, доступністю та reduced motion.
4. Створити компактну дизайн-систему для severity, entity kind, provider status, status badge, таблиць, фільтрів, панелей і скелетонів.
5. Виправити граф і завантажувати його за потреби, щоб великі графи не гальмували сторінку.

## P1 — основний шлях аналітика

### 1. Список розслідувань

- Результати з API з пошуком, фільтрами статусу та пагінацією.
- Створення нового кейсу в modal/drawer.
- Картка показує лише реальні counts, owner, updatedAt і status.

### 2. Аналіз сутностей

- Один пошук з автовизначенням типу (IP/domain/email/URL/hash/wallet) і ручним вибором.
- Вибір кейсу для запиту, видимий список доступних провайдерів та їхніх статусів.
- Після запуску показувати прогрес job, картки провайдерів у реальному часі, помилки й rate limit.

### 3. Досьє сутності

- Заголовок: значення, тип, risk score, останнє сканування, дії.
- Вкладки: Findings, Provider results, Relations, Timeline, Notes/Evidence.
- Для кожної знахідки показувати severity, confidence, provider, час, посилання/первинне джерело та дію «додати до кейсу/виключити».

## P2 — робоча область розслідування

- Режими `Graph`, `Timeline`, `Findings`, `Evidence` в одному кейсі.
- Три панелі: фільтри → область дослідження → панель деталей.
- Граф: фільтри за типом, severity, часом і confidence, focus/expand, найкоротший шлях, збережене представлення.
- Findings: черга первинного аналізу, призначення, resolve/dismiss, збережені фільтри.

## Правила UX

- Не показувати вигадані метрики чи статуси на робочих екранах.
- Основні дії доступні з клавіатури, текст щонайменше 12–14 px, колір не є єдиним позначенням severity.
- Анімації вимикаються через `prefers-reduced-motion`; custom cursor не використовується на touch і не ламає системний курсор.
- Сирі provider payloads доступні на запит і не перевантажують основний екран.
- AI-summary потребує списку джерел і явного позначення inference.

## Що потрібно від backend до початку P1

1. Стабільні endpoints/DTO та WebSocket events з `api-contract.md`.
2. `GET /providers` з enabled/status/supports/rate-limit metadata.
3. Узгоджена модель entity ownership — див. `decisions.md`.
4. Явні error codes для validation, forbidden, rate limited, provider unavailable і job failed.
