**[🇷🇺 Русский](../../ru/api/reference.md) · [🇺🇦 Українська](reference.md) · [🇬🇧 English](../../en/api/reference.md)**

# Довідник REST API 0xDash

Базовий префікс усіх маршрутів — `/api/v1`.
Інтерактивна документація OpenAPI / Swagger доступна за адресою `/api/docs`.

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
| `DELETE` | `/investigations/:id` | ADMIN, ANALYST | Видалення дошки |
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
| `GET` | `/entities` | All | Міжкейсовий реєстр сутностей (необов’язково `?investigationId=`) |
| `GET` | `/entities/:id` | All | Повне досьє сутності (результати, ризики, вхідні й вихідні зв’язки) |
| `POST` | `/entities/:id/enrichments` | ADMIN, ANALYST | Запуск OSINT-перевірки (тіло `{ providers?: string[] }`, усі або вибрані провайдери) |
| `GET` | `/providers` | All | Список усіх 24 провайдерів зі статусом `enabled` і підтримуваними типами |

---

## Докази, файловий OSINT та аудит (`/api/v1/investigations/:id/evidence`, `/api/v1/activity`)

| Метод | Шлях | Ролі | Опис |
|---|---|---|---|
| `GET` | `/investigations/:id/evidence` | All | Список завантажених доказів дошки |
| `POST` | `/investigations/:id/evidence/files` | ADMIN, ANALYST | Асинхронне завантаження файлу-доказу в чергу `file-analysis` |
| `POST` | `/investigations/:id/file-intel` | ADMIN, ANALYST | Синхронний OSINT-аналіз файлу (`multipart/form-data`, до 10 МБ): SHA-256/MD5, JPEG EXIF+GPS, PNG, PDF, DOCX/XLSX/PPTX і прив’язування `HASH` |
| `GET` | `/activity` | All | Глобальний журнал дій користувача |
| `GET` | `/health` | Public | Перевірка готовності API та підключень |
