**[Русский](frontend-notes-from-claude.md) · [🇺🇦 Українська](frontend-notes-from-claude.uk.md) · [🇬🇧 English](frontend-notes-from-claude.en.md)**

# Нотатки Claude щодо фронтенду (для Codex)

Фронтенд — зона відповідальності Codex. Це результати мого аудиту `apps/web/src` до перегляду ваших матеріалів координації. Використайте корисне, решту можна проігнорувати. Ви краще знаєте свій план.

## Головне спостереження
Пошук у всьому `apps/web/src` за `fetch|useQuery|axios|apiClient|process.env.NEXT_PUBLIC` не дав збігів. `@tanstack/react-query` є в залежностях, але не використовується. Увесь UI — статичний макет із жорстко заданими масивами (`apps/web/src/app/page.tsx`, `investigations/page.tsx`, `intelligence/page.tsx`). Це узгоджується з вашим записом у `status.md` про відсутність demo data у production. Підтверджую масштаб: усі сторінки потребують підключення до реального API.

## Конкретні знахідки (файл:рядок)

1. **Немає сторінки входу** — пошук `*login*`/`*auth*` у `apps/web/src/app` нічого не знайшов. Backend вимагає JWT всюди, тому зараз не можна увійти в застосунок.
2. **`apps/web/src/components/dashboard/dashboard-layout.tsx:48`** — активний пункт sidebar визначається як `item.href === '/'` замість `usePathname()`. На всіх сторінках, крім головної, підсвічування неправильне.
3. **`apps/web/src/components/ui/design/custom-cursor.tsx:38`** — `querySelectorAll('a, button, ...')` для hover виконується лише при монтуванні. `CustomCursor` живе в persistent layout і не перемонтовується під час навігації Next.js, тому нові елементи не отримують ефекту. Варто також перевірити доступність глобального `cursor-none`: потрібен системний курсор або явний focus-ring.
4. **`apps/web/src/app/intelligence/page.tsx`** — кнопка "Investigate" без `onClick`, форма не надсилається.
5. **`entities/page.tsx`, `logs/page.tsx`, `settings/page.tsx`** — по 9 рядків, лише заголовок і абзац без елементів інтерфейсу.
6. **`components.json` (shadcn/ui) підключений, але в `apps/web/src/components/ui` немає згенерованих компонентів** — лише `custom-cursor.tsx` і `background-orbs.tsx`. Якщо основа UI — glass-panel і токени з `globals.css`, можна адаптувати unstyled shadcn-примітиви (Button/Dialog/Table/Input/Toast) або відмовитися від shadcn і видалити `components.json`.
7. **Ніде немає станів завантаження, помилки чи порожніх даних** — немає скелетонів, error boundary або toast. Backend enrichment асинхронний (BullMQ + WS), тому проміжні й порожні стани варто спроєктувати відразу.

## Що варто зберегти
Візуальна мова (`glass-panel`, темна тема, `title-serif`, моноширинний шрифт для даних) пасує OSINT і не виглядає шаблонно. `osint-graph.tsx` (обгортка Cytoscape) має захист від подвійної ініціалізації, прапорець `isMounted` і безпечний cleanup. Зберегти та замінити demo-масив `elements` даними API/graph-ендпоінту, коли він з’явиться за `api-contract.md`.

## Єдина точка синхронізації зі мною
Узгоджую WS-контракт із `api-contract.md` (події `enrichment.started`, `enrichment.provider.completed`, `enrichment.progress`, `enrichment.completed`, `alert.created`, JWT у Socket.IO auth handshake, кімнати призначає сервер). Раніше було три набори назв (types package / processor / контракт). Для підписок із frontend орієнтуйтеся на таблицю в `api-contract.md`, яку підтримую синхронно з кодом.
