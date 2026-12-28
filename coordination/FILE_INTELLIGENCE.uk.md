**[Русский](FILE_INTELLIGENCE.md) · [🇺🇦 Українська](FILE_INTELLIGENCE.uk.md) · [🇬🇧 English](FILE_INTELLIGENCE.en.md)**

# File Intelligence: метадані, медіа та документи

## Мета

Перетворити вкладення розслідування на перевірні артефакти: безпечно прийняти файл, обчислити хеші, витягти й показати метадані та зберегти їх походження.

Працювати лише з файлами, на обробку яких користувач має законне право. Не виконувати вкладені файли, активний вміст чи макроси та не переходити за зовнішніми URL.

## Типи першої версії

| Формат | Витягуємо |
|---|---|
| JPEG, PNG, WebP, HEIC, TIFF | EXIF, XMP, IPTC: дата/час, камера, ПЗ, орієнтація, GPS, автор/авторські права, мініатюра, розміри |
| PDF | document info/XMP: автор, creator, producer, створено/змінено, кількість сторінок, вкладені файли, ознаки JavaScript/actions |
| DOCX, XLSX, PPTX | OOXML core/app properties: автор, компанія, створено/змінено, застосунок, редакція, шаблон; вкладені об’єкти/ознаки макросів |
| MP3, WAV, MP4, MOV | метадані контейнера/аудіо/відео: тривалість, кодек, розміри, дата створення, GPS за наявності |
| Будь-який файл | SHA-256, SHA-1, MD5, MIME type, розмір, magic bytes, ім’я, час завантаження |

## Backend: завдання Claude

### Pipeline

1. Upload створює `Evidence` зі станом `UPLOADED`; файл потрапляє в ізольоване object storage/локальне сховище поза public path.
2. Worker отримує job `file.analyze` і визначає справжній MIME за magic bytes, а не за розширенням.
3. У sandbox/container з лімітами CPU/RAM/time витягуються metadata і hashes. Без запуску документа, рендерингу активного вмісту чи вихідних запитів.
4. Результат зберігається як нормалізований `FileAnalysis`, а початковий output extractor — як обмежений raw payload.
5. З metadata створюються лише перевірні relations/findings, наприклад `captured_at`, `geolocated_at`, `created_by_software`; confidence і source=`file_metadata` обов’язкові.
6. Клієнт отримує авторизовані progress/result через WebSocket лише для свого кейсу.

### Запропоновані моделі

```prisma
model FileAnalysis {
  id           String   @id @default(uuid())
  evidenceId   String   @unique
  evidence     Evidence @relation(fields: [evidenceId], references: [id], onDelete: Cascade)
  status       String   // QUEUED | RUNNING | COMPLETED | FAILED | UNSUPPORTED
  detectedMime String?
  sha256       String?
  sha1         String?
  md5          String?
  metadata     Json?
  warnings     Json?
  analyzedAt   DateTime?
  createdAt    DateTime @default(now())
}
```

### API/WS

| Метод/Event | Призначення |
|---|---|
| `POST /investigations/:id/evidence/files` | multipart upload; повертає evidence/job ID |
| `GET /evidence/:id` | метадані, хеші, warnings, доступний preview |
| `POST /evidence/:id/analyze` | повторний аналіз за потреби |
| `file.analysis.progress` | `{ evidenceId, stage, progress }` |
| `file.analysis.completed` | `{ evidenceId, analysisId, status, warningCount }` |

### Захист

- Allowlist типів і розміру, MIME звіряється з magic bytes.
- Antivirus/malware scan має окремий статус, успішний metadata parse не робить файл безпечним.
- Екранувати всі відображувані рядки metadata, не вставляти HTML/XMP як markup.
- Короткоживучі signed download URLs, case-level authorization, audit log для upload/download/analyze.
- Не можна публічно роздавати original files, EXIF GPS чи raw payload без перевірки доступу.

## Frontend: завдання Codex

### Evidence upload

- Drag-and-drop, file picker і вставлення з clipboard.
- До відправлення: ім’я, розмір, підтримка формату, попередження про чутливі дані та вибір кейсу.
- Після відправлення статус `uploading → queued → extracting → completed/failed`; користувач залишається на сторінці.

### File dossier

- Summary: preview, detected type, розміри, created/modified, SHA-256 і кнопка copy.
- Metadata: групи Capture, Device, Location, Document, Software, Integrity; відсутні поля не показуються порожніми.
- Warnings: embedded JavaScript, macros, невідповідність MIME/розширення, майбутній timestamp, точність геолокації, помилка парсингу.
- Raw view доступний за явною дією, дані легко копіюються для forensic workflow.

### Фото й геодані

- EXIF GPS показується на карті лише за наявності даних і доступу до evidence.
- Показуємо точність, altitude, capture timestamp і неоднозначність часового поясу.
- Кнопки: створити LOCATION entity, додати до graph, прибрати GPS з експортованого звіту.
- За замовчуванням не виконуємо reverse geocoding через сторонній сервіс, бо це витік чутливих координат. Лише opt-in backend proxy з явним джерелом.

### UX якості даних

- Розділяємо `extracted` (отримано з файлу) та `inferred` (висновок системи).
- Кожне поле показує джерело: EXIF/XMP/IPTC/PDF/OOXML/container.
- «Метадані відсутні» — нормальний результат, це не помилка і не доказ очищення файлу.

## Майбутні розширення після безпечного MVP

- OCR для зображень/PDF з локальним або безпечним обробником.
- Perceptual hashes (pHash/dHash) для пошуку майже однакових зображень у дозволеному наборі evidence.
- YARA/ClamAV в ізольованому worker та IOC extraction з документів.
- Thumbnail/contact sheet, PDF rendering і порівняння двох зображень.
- STIX/CSV/PDF експорт із вибором, чи включати GPS та персональні метадані.

## Критерії готовності MVP

Користувач завантажує JPEG або PDF у доступний кейс, отримує SHA-256 і безпечно показані метадані. Для JPEG з EXIF GPS бачить координати й карту та може пов’язати їх із кейсом. Інший користувач без доступу не може отримати файл, metadata, job status чи WebSocket event.
