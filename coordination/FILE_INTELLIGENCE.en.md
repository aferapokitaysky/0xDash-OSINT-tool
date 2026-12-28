**[Русский](FILE_INTELLIGENCE.md) · [🇺🇦 Українська](FILE_INTELLIGENCE.uk.md) · [🇬🇧 English](FILE_INTELLIGENCE.en.md)**

# File Intelligence: metadata, media and documents

## Goal

Turn investigation attachments into verifiable artifacts by safely accepting files, hashing them, extracting and displaying metadata, and preserving provenance.

Process only files the user has a legal right to handle. Never execute attachments, active content or macros, or follow external URLs.

## Initial file types

| Format | Extracted data |
|---|---|
| JPEG, PNG, WebP, HEIC, TIFF | EXIF, XMP, IPTC: date/time, camera, software, orientation, GPS, author/copyright, thumbnail, dimensions |
| PDF | document info/XMP: author, creator, producer, created/modified, page count, embedded files, JavaScript/actions indicators |
| DOCX, XLSX, PPTX | OOXML core/app properties: author, company, created/modified, application, revision, template; embedded objects/macros indicators |
| MP3, WAV, MP4, MOV | container/audio/video metadata: duration, codec, dimensions, creation date, GPS if present |
| Any file | SHA-256, SHA-1, MD5, MIME type, size, magic bytes, filename, upload time |

## Backend: Claude's task

### Pipeline

1. Upload creates `Evidence` with state `UPLOADED`; the file goes to isolated object/local storage outside the public path.
2. The worker receives a `file.analyze` job and detects the actual MIME from magic bytes, ignoring the extension.
3. Extract metadata and hashes in a sandbox/container with CPU/RAM/time limits. Do not run documents, render active content or make outbound requests.
4. Store the result as normalized `FileAnalysis` and the original extractor output as a bounded raw payload.
5. Create only verifiable relations/findings from metadata, such as `captured_at`, `geolocated_at`, `created_by_software`; confidence and source=`file_metadata` are required.
6. The client receives authorized progress/results over WebSocket only for its own case.

### Proposed models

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

| Method/Event | Purpose |
|---|---|
| `POST /investigations/:id/evidence/files` | multipart upload; returns evidence/job ID |
| `GET /evidence/:id` | metadata, hashes, warnings, available preview |
| `POST /evidence/:id/analyze` | rerun analysis when needed |
| `file.analysis.progress` | `{ evidenceId, stage, progress }` |
| `file.analysis.completed` | `{ evidenceId, analysisId, status, warningCount }` |

### Protection

- Allowlist file types and sizes, and verify MIME against magic bytes.
- Antivirus/malware scanning has a separate status; successful metadata parsing does not make a file safe.
- Escape displayed metadata strings and never insert HTML/XMP as markup.
- Use short-lived signed download URLs, case-level authorization and audit logs for upload/download/analyze.
- Never expose original files, EXIF GPS or raw payloads publicly without checking access.

## Frontend: Codex's task

### Evidence upload

- Drag-and-drop, file picker and clipboard paste.
- Before submission show name, size, format support, a sensitive-data warning and case selection.
- After submission show `uploading → queued → extracting → completed/failed`; the user stays on the page.

### File dossier

- Summary: preview, detected type, dimensions, created/modified, SHA-256 and a copy button.
- Metadata: group by Capture, Device, Location, Document, Software, Integrity; omit absent fields.
- Warnings: embedded JavaScript, macros, MIME/extension mismatch, future timestamp, location precision, parsing error.
- Raw view requires an explicit action and can be easily copied for forensic work.

### Photos and geodata

- Show EXIF GPS on the map only when present and the user has evidence access.
- Show accuracy, altitude, capture timestamp and timezone ambiguity.
- Buttons: create a LOCATION entity, add it to the graph, remove GPS from the exported report.
- Do not use third-party reverse geocoding by default because it leaks sensitive coordinates. Allow only an opt-in backend proxy with a clear source.

### Data quality UX

- Distinguish `extracted` (from the file) and `inferred` (system inference).
- Each field shows its source: EXIF/XMP/IPTC/PDF/OOXML/container.
- “No metadata” is a normal result, not an error or proof that the file was scrubbed.

## Future extensions after the safe MVP

- OCR for images/PDFs with a local or safe processor.
- Perceptual hashes (pHash/dHash) to find near-duplicate images within the authorized evidence set.
- YARA/ClamAV in an isolated worker and IOC extraction from documents.
- Thumbnails/contact sheets, PDF rendering and comparison of two images.
- STIX/CSV/PDF export with a choice of whether to include GPS and personal metadata.

## MVP definition of done

The user uploads a JPEG or PDF to an authorized case, receives SHA-256 and safely displayed metadata, and can view coordinates on a map and associate them with the case when a JPEG contains EXIF GPS. Another user without access cannot retrieve the file, metadata, job status or WebSocket event.
