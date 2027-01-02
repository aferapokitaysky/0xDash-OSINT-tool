**[🇷🇺 Русский](../../ru/api/reference.md) · [🇺🇦 Українська](reference.md) · [🇬🇧 English](../../en/api/reference.md)**

# Довідник REST API 0xDash

Базовий префікс усіх маршрутів — `/api/v1`.
Інтерактивна документація OpenAPI / Swagger доступна за адресою `/docs` (у dev-режимі або з `ENABLE_SWAGGER=true`).

Захищені маршрути потребують заголовка `Authorization: Bearer <accessToken>`. Доступ перевіряють RBAC (`ADMIN`, `ANALYST`, `VIEWER`) та `AccessControlService`.

---

## Автентифікація і профіль (`/api/v1/auth`)

| Метод | Шлях | Ролі | Опис |
|---|---|---|---|
| `POST` | `/auth/register` | Public | Реєстрація нового користувача |
| `POST` | `/auth/login` | Public | Вхід за `email`, `password` і необов’язковим `totpCode` → `accessToken`, `refreshToken` |
| `POST` | `/auth/refresh` | Public | Оновлення пари токенів за `refreshToken` |
| `POST` | `/auth/logout` | Auth | Відкликання поточного `refreshToken` |
| `GET` | `/auth/me` | Auth | Профіль і статистика користувача (дошки, сутності, зв’язки) |
| `PATCH` | `/auth/profile` | Auth | Оновлення відображуваного імені (`displayName`) |
| `POST` | `/auth/change-password` | Auth | Зміна пароля з перевіркою поточного |
| `POST` | `/auth/seed-phrase` | Auth | Генерація 12-слівної seed-фрази відновлення |
| `GET` | `/auth/sessions` | Auth | Список активних сесій (refresh-токенів) |
| `POST` | `/auth/sessions/revoke-others` | Auth | Завершення всіх інших сесій |

---

## Розслідування / Дошки (`/api/v1/investigations`)

| Метод | Шлях | Ролі | Опис |
|---|---|---|---|
| `GET` | `/investigations` | All | Список доступних дошок із лічильниками сутностей і доказів |
| `POST` | `/investigations` | ADMIN, ANALYST | Створення дошки (`title`, `description`, `tags`) |
| `GET` | `/investigations/:id` | All | Деталі дошки |
| `PATCH` | `/investigations/:id` | ADMIN, ANALYST | Оновлення назви, опису, тегів папок/обраного (`folder:*`, `fav`) і статусу |
| `DELETE` | `/investigations/:id` | ADMIN, ANALYST | Видалення дошки разом із файлами доказів, історією AI-чату, осиротілими сутностями й документами пошуку |
| `GET` | `/investigations/:id/entities` | All | Список прив’язаних сутностей |
| `POST` | `/investigations/:id/entities` | ADMIN, ANALYST | Створення/прив’язування сутності (`kind`, `value`, `notes`) |
| `DELETE` | `/investigations/:id/entities/:entityId` | ADMIN, ANALYST | Відв’язування сутності |
| `GET` | `/investigations/:id/graph` | All | Повний граф: вузли з дедуплікованими `results` і `findings` для кореневих і пов’язаних вузлів, ребра та збережений оверлей (`positions`, `notes`, `maps`, `manualEdges`, `clusters`, `strokes`, `snapshots`) |
| `POST` | `/investigations/:id/graph` | ADMIN, ANALYST | Збереження стану оверлею дошки |
| `GET` | `/investigations/:id/timeline` | All | Хронологія подій розслідування |
| `GET` | `/investigations/:id/correlations` | All | В інших яких доступних дошках є сутності цієї дошки |
| `POST` | `/investigations/:id/pivot/:entityId` | ADMIN, ANALYST | Pivot Playbook: додати до черги перевірку сутності й найближчих сусідів (до 5 вузлів) |

---

## Сутності й OSINT-провайдери (`/api/v1/entities`, `/api/v1/providers`)

| Метод | Шлях | Ролі | Опис |
|---|---|---|---|
| `GET` | `/entities` | All | Міжкейсовий реєстр сутностей (`?investigationId=&q=&kind=&cursor=&limit=`) |
| `GET` | `/entities/:id` | All | Повне досьє сутності (результати, ризики, вхідні й вихідні зв’язки) |
| `PATCH` | `/entities/:id` | ADMIN, ANALYST | Оновлення значення, типу та нотаток сутності |
| `DELETE` | `/entities/:id` | ADMIN, ANALYST | Видалення сутності з реєстру (з перевіркою доступу) |
| `DELETE` | `/entities/orphans` | ADMIN | Очищення невикористаних сутностей, не прив’язаних до жодної активної дошки |
| `POST` | `/entities/:id/enrichments` | ADMIN, ANALYST | Запуск OSINT-перевірки (`{ providers?: string[], forceRefresh?: boolean }`) |
| `GET` | `/enrichments/:jobId` | ADMIN, ANALYST | Статус фонової задачі BullMQ |
| `GET` | `/providers` | All | Список усіх 53 провайдерів зі статусом `enabled`, масками ключів і типами |
| `PUT` | `/providers/:name/key` | ADMIN | Збереження (AES-256-GCM) і гаряча активація API-ключа провайдера |
| `DELETE` | `/providers/:name/key` | ADMIN | Видалення збереженого API-ключа провайдера |
| `GET` | `/ai/status`, `/ai/models` | All | Статус AI-агента та список моделей Gemini/Ollama |
| `POST` | `/ai/models/probe` | ADMIN | Жива перевірка Gemini API-ключа без збереження |
| `PUT` / `DELETE` | `/ai/config` | ADMIN | Збереження (AES-256-GCM) або скидання конфігурації AI |
| `GET` / `PUT` / `DELETE` | `/ai/investigations/:id/chat` | All / ADMIN, ANALYST | Завантаження, збереження або очищення історії AI-чату дошки |
| `POST` | `/ai/investigations/:id/analyze`, `/agent` | ADMIN, ANALYST | Швидкий аналіз або автономний 43-інструментний AI-агент (до 16 кроків) |
| `POST` / `GET` / `DELETE` | `/investigations/:id/wallet-monitors` | ADMIN, ANALYST / All | Запуск, список, rescan, UTXO/ціни, винесення транзакцій на граф і зупинка моніторингу |

---

## Докази, файловий OSINT та аудит (`/api/v1/investigations/:id/evidence`, `/api/v1/activity`)

| Метод | Шлях | Ролі | Опис |
|---|---|---|---|
| `GET` | `/investigations/:id/evidence` | All | Список завантажених доказів дошки |
| `POST` | `/investigations/:id/evidence/files` | ADMIN, ANALYST | Асинхронне завантаження файлу-доказу в чергу `file-analysis` |
| `POST` | `/investigations/:id/file-intel` | ADMIN, ANALYST | Синхронний OSINT-аналіз файлу (`multipart/form-data`, до 10 МБ): SHA-256/MD5, JPEG EXIF+GPS, PNG, PDF, DOCX/XLSX/PPTX і прив’язування `HASH` |
| `GET` | `/activity` | All | Глобальний журнал дій користувача |
| `GET` | `/health` | Public | Перевірка готовності API та підключень |
