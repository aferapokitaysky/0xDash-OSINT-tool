**[Русский](FRONTEND_HANDOFF.ru.md) · [🇺🇦 Українська](FRONTEND_HANDOFF.uk.md) · [🇬🇧 English](FRONTEND_HANDOFF.md)**

# Передача frontend — PR #4

## Що передано

- Адаптивна оболонка робочої області аналітика із захищеними маршрутами, мобільною навігацією та станами помилки й відсутньої сторінки.
- Вхід, реєстрація, умовна перевірка TOTP, вихід та автоматичне оновлення access token.
- Огляд, список і створення розслідувань, робоча область кейсу, пошук, реєстр/досьє сутностей, аудит і налаштування джерел.
- Статус enrichment у реальному часі через автентифікований Socket.IO (`/ws`, `/events`); оператор бачить стан перепідключення та correlation ID backend.
- Збережений граф розслідування з відкладеним завантаженням Cytoscape (початковий bundle кейсу — 123 kB).
- UI завантаження файлів-доказів готовий до ендпоінту аналізу backend P1.
- Створено production standalone Next image, виконано smoke-тест контейнера, `GET /login` повернув 200.

## Перевірка

- `pnpm --filter @osint/web lint`
- `pnpm --filter @osint/web exec tsc --noEmit`
- `pnpm --filter @osint/web build`
- `docker build -f apps/web/Dockerfile -t osint-web:frontend-check .`
- `docker run -d --name osint-web-smoke -p 3005:3000 osint-web:frontend-check`
- `curl -fsSI http://localhost:3005/login` → 200

## Порядок злиття

1. Злити PR #5 (основа CI).
2. Злити PR #3 (backend P0).
3. Злити PR #4 (цей frontend).

## Залежності активації backend P1

UI підготовлено, але функції запрацюють після появи ендпоінтів backend із `api-contract.md`.

- `GET /providers`
- Ендпоінти додавання/списку сутностей кейсу з міграцією `InvestigationEntity`.
- Ендпоінти завантаження доказів, аналізу метаданих/файлів і списку доказів.
- Ендпоінт стрічки активності/аудиту.
- Відповіді колекцій з пагінацією/курсором.
- Відповідь обходу графа замість лише збереженого стану.

Поточний API-адаптер у `apps/web/src/lib/api.ts` підтримує роботу P0 (auth, розслідування, сутності, enrichment, збережений граф) під час переходу.
