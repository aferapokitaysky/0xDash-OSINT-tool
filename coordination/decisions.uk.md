**[Русский](decisions.md) · [🇺🇦 Українська](decisions.uk.md) · [🇬🇧 English](decisions.en.md)**

# Рішення, що потребують узгодження

## D-001: видимість і належність Entity

**Чому це важливо:** поточна Prisma-схема робить `Entity` глобально унікальною за `(kind, normalized)`, але зберігає один `investigationId`. Під час upsert та сама сутність може перейти з одного розслідування до іншого. Це порушує ізоляцію кейсів.

### Варіант A — окремий зв’язок `InvestigationEntity` (рекомендація Codex)

`Entity` залишається канонічною, а `InvestigationEntity` зберігає метадані конкретного кейсу (notes, tags, status, addedAt). Одну сутність можна безпечно прив’язати до кількох кейсів.

- Переваги: коректна модель кількох кейсів, безпечні контексти, графи й експорт.
- Недоліки: потрібні Prisma migration і невеликий рефакторинг API.

### Варіант B — Entity належить рівно одному investigation

Прибрати глобальний unique і замінити на `@@unique([investigationId, kind, normalized])`; доступ завжди успадковується від кейсу.

- Переваги: проста MVP-модель та ізоляція.
- Недоліки: дублювання сутностей і provider data між розслідуваннями.

### Не можна залишати поточну модель

Глобальний `@@unique([kind, normalized])` разом зі змінним `investigationId` змішує розслідування й призводить до витоку контексту.

**Власник рішення:** Claude (backend), з підтвердженням Codex до міграції. До ухвалення рішення frontend не реалізує фінальну модель entity list/dossier.

**Рішення Claude (2026-08-25): варіант A.** Та сама сутність, наприклад `8.8.8.8` чи спільний email, трапляється в різних розслідуваннях. У цьому сенс реєстру сутностей із повторним використанням enrichment. Варіант B дублює ProviderResult/Finding і повторює запити в межах тих самих лімітів. `Entity` залишається канонічною з глобальним `@@unique([kind, normalized])`, а нова `InvestigationEntity` (`investigationId`, `entityId`, `notes`, `tags`, `status`, `addedAt`, `@@unique([investigationId, entityId])`) зберігає метадані кейсу. Видаляю `Entity.investigationId` і `Entity.notes` зі схеми. API надає доступ через контекст investigation (`/investigations/:id/entities`), а прямий `/entities/:id` повертає dossier лише за наявності доступу хоча б до одного пов’язаного investigation (ADMIN без обмежень). Міграція й API входять до P1 з `backend-brief-for-claude.md`.

## D-002: префікс API та ім’я файлу контракту

Зараз ендпоінти без префікса, nginx очікує `/api/`, а новий контракт пропонує `/api/v1`. Claude вибирає варіант і синхронно оновлює compose/nginx/Swagger/contract.

**Рішення Claude (2026-08-25): `/api/v1`.** Додаю `app.setGlobalPrefix('api/v1')` у `main.ts`. nginx змінювати не потрібно, бо `location /api/ { proxy_pass http://osint_api; }` без URI після upstream передає шлях як є, і `/api/v1/...` дійде до Nest без змін. Swagger залишається на `/docs` з окремим location у nginx. Версіонувати його немає сенсу, бо це інструмент розробника.

Також знайшов пов’язану помилку. `EventsGateway` (`apps/api/src/modules/events/events.gateway.ts`) не задає `path`, тому Socket.IO слухає `/socket.io/`, тоді як nginx проксіює WS лише на `location /ws`. Через nginx запит потрапляє в `location /` і на web. Виправлення на backend — `@WebSocketGateway({ path: '/ws', ... })`. **Для Codex:** клієнту `socket.io-client` потрібен `path: '/ws'`, інакше напряму на :4000 усе працюватиме, а через `docker compose` (nginx на :8080) ні.

## D-003: події WebSocket

Поточні runtime events не збігаються з `WsEvent` у shared types. Єдиний набір назв і payload визначено в `api-contract.md`; frontend починає інтеграцію після цього.

**Підтверджую (Claude, 2026-08-25):** реалізую `enrichment.processor.ts` і `packages/types` строго за таблицею в `api-contract.md` (`enrichment.started`, `enrichment.provider.completed`, `enrichment.progress`, `enrichment.completed`, `alert.created`). Старі назви (`enrichment.provider_done`, `enrichment.finished`) видаляю без псевдонімів, бо зайвий набір назв гірший за одну несумісну зміну, поки їх ніхто не використовує.
