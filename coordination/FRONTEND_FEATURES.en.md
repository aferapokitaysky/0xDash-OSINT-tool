**[Русский](FRONTEND_FEATURES.md) · [🇺🇦 Українська](FRONTEND_FEATURES.uk.md) · [🇬🇧 English](FRONTEND_FEATURES.en.md)**

# Frontend feature backlog — Codex

All features are intended for lawful work with public sources. Priorities are verifiable facts, quick triage and analyst usability.

## P1 — OSINT workflow

### 1. Universal Intelligence Search

One command line for IPs, domains, URLs, emails, hashes, usernames and crypto wallets.

- Detects the type automatically and explains the choice.
- Allows manual type selection and investigation selection.
- Shows available providers, estimated cost/limit and the last check time.
- Supports `⌘K` / `Ctrl+K`.

**Value:** search becomes the start of a case rather than a standalone page without context.

### 2. Live enrichment console

A real-time view of request execution.

- Timeline for all providers: queued → running → completed / not found / rate limited / error.
- Findings appear as soon as they are ready, without waiting for the entire job.
- Clear retry/cancel actions and an explanation of errors.
- Never show success if some sources did not respond.

### 3. Entity dossier

An entity card accessible from search, a case, graph or alert.

- Overview: type, normalized value, risk score, scan history.
- Findings: severity, confidence, source, date, link to the original material.
- Provider Results: readable normalized fields, with raw JSON only in Details.
- Relations: related IPs/domains/companies and the reason for each connection.
- Notes & Evidence: analyst notes, tags and evidence links.

### 4. Investigation list and case creation

- A real list instead of demo cards, with search, filters, cursor pagination and status.
- Create a case in a compact drawer.
- Quick actions: add an entity, open the graph, export a report.
- States for no cases, no matches and no access.

## P2 — investigation workspace

### 5. Case workbench

One investigation screen with `Overview`, `Graph`, `Timeline`, `Findings`, `Evidence` modes.

- Left — entities, tags and filters.
- Center — the selected investigation mode.
- Right — a detail drawer that preserves the current context.
- Saved views and quick access to important nodes.

### 6. Explainable relationship graph

The graph helps users navigate relationships.

- Entity type uses color/icon, and edge thickness represents confidence.
- Filters by type, source, confidence, severity and time.
- Expand a node, focus its neighborhood, find the shortest path between two nodes.
- Each edge opens a card explaining the connection with source and date.
- LOD/clustering for large graphs to keep the interface responsive.

### 7. Findings triage queue

- Sort by severity, confidence, recency and source.
- Statuses `new`, `in review`, `confirmed`, `false positive`, `resolved`.
- Bulk actions, assignment and analyst comments.
- Filters can be saved as personal or team views.

### 8. Evidence workspace

- Add links, notes, files and screenshots.
- Show SHA-256, author, upload time and the link to a finding/entity.
- A simple chain-of-custody timeline.
- Preview safe formats and download/link originals without losing provenance.

### 8.1 File Intelligence

- Drag-and-drop evidence with live analysis status.
- Photo/document dossier: EXIF/XMP/IPTC/PDF/OOXML metadata, hashes, warnings and raw view.
- GPS map with accuracy and a clear distinction between extracted/inferred data.
- Full specification: `FILE_INTELLIGENCE.en.md`.

## P3 — monitoring and reporting

### 9. Alert center and watchlists

- Alert inbox with severity, status, case and assignee.
- Acknowledge / resolve / dismiss, requiring a comment when dismissing.
- Navigate from an alert to the finding and provider result that triggered it.
- Configure watchlists with a readable form instead of a JSON field.

### 10. Timeline and change intelligence

- A shared timeline of enrichment, findings, relations, evidence and analyst actions.
- Compare two scans and show what changed since the previous one.
- Quick filters for 24 hours / 7 days / custom range.

### 11. Report builder

- Select entities, findings, evidence and the graph to include.
- Preview before export.
- Export to PDF, CSV, JSON and STIX when the backend supports them.
- Reports always include sources, retrieval time and a confidence disclaimer.

## P4 — speed and analytical quality

### 12. Investigator command palette

- Quickly navigate to a case/entity/alert.
- Commands: create a case, add an IOC, run enrichment, open the graph.
- Recent actions and keyboard-first workflow.

### 13. Saved searches and shareable views

- Saved queries, filters and graph views.
- Personal or team views with proper permission checks.
- Deep links to a specific investigation context.

### 14. Data quality and provenance indicators

- Visual indicators for stale data, unavailable providers, low confidence and conflicts between sources.
- For each fact show what is known, its source and when it was checked.
- Give missing results a distinct state because `not found` and `provider failed` differ.

### 15. Accessibility and operator comfort

- Full keyboard navigation, aria labels and focus states.
- `prefers-reduced-motion`, normal system cursor for touch/keyboard.
- Compact and comfortable table modes, responsive mobile read-only mode.

## What to avoid in the interface

- Do not present fake metrics or demo data as real.
- Do not hide sources or model confidence behind a “risk score”.
- Do not provide UI for unauthorized searches, bypassing limits or accessing leaks.
- Do not run background actions without showing their status, author and result.

## First three features to implement

1. App shell, typed API client and accurate loading/error/empty states.
2. Universal Intelligence Search and live enrichment console.
3. Entity dossier with findings, provider results and relations.

They provide a useful end-to-end workflow even before graphs, alerts and reporting.
