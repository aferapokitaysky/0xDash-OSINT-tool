**[Русский](FRONTEND_PLAN.md) · [🇺🇦 Українська](FRONTEND_PLAN.uk.md) · [🇬🇧 English](FRONTEND_PLAN.en.md)**

# Frontend — Codex plan

## Product direction

The interface should be an analyst’s tool. Each screen should help users understand the situation, see the source of each fact, act and save the result to a case.

## Current state

- `Overview`, `Investigations` and `Intelligence` use static demo data.
- `Entities`, `Logs` and `Settings` are placeholders.
- There is no auth flow, API client, React Query provider, WebSocket lifecycle or loading/error/empty states.
- Navigation always highlights Overview, and mobile navigation is missing.
- The graph receives demo elements and breaks the production build due to incorrect Cytoscape style typings.

## P0 — foundation

1. Remove demo data from production views and add accurate loading, empty and error states.
2. Configure a typed API client, React Query, token refresh, an error boundary and shared notifications.
3. Build the app shell with active navigation, a mobile sidebar, profile/logout, accessibility and reduced motion.
4. Create a compact design system for severity, entity kind, provider status, badges, tables, filters, drawers and skeletons.
5. Fix the graph and lazy-load it so large graphs do not slow the page.

## P1 — core analyst workflow

### 1. Investigation list

- API results with search, status filters and pagination.
- Create a new case in a modal/drawer.
- The card shows only real counts, owner, updatedAt and status.

### 2. Entity Intelligence

- One search input with automatic type detection (IP/domain/email/URL/hash/wallet) and manual selection.
- Select a case for the request and show available providers and their statuses.
- After launch show job progress, streaming provider cards, errors and rate limits.

### 3. Entity dossier

- Header: value, type, risk score, last scan and actions.
- Tabs: Findings, Provider results, Relations, Timeline, Notes/Evidence.
- Each finding shows severity, confidence, provider, time, link/original source and an add-to-case/exclude action.

## P2 — Investigation workspace

- `Graph`, `Timeline`, `Findings`, `Evidence` modes within one case.
- Three panels: filters → investigation area → detail drawer.
- Graph: filters by type, severity, time and confidence, focus/expand, shortest path and saved view.
- Findings: triage queue, assignment, resolve/dismiss and saved filters.

## UX rules

- Do not show invented metrics or statuses on production screens.
- Key actions are keyboard accessible, text is at least 12–14 px, and color is not the only severity indicator.
- Disable animations via `prefers-reduced-motion`; avoid custom cursors on touch and preserve the system cursor.
- Raw provider payloads are available on demand without crowding the primary view.
- AI summaries require a source list and explicit inference labels.

## Backend requirements before P1

1. Stable endpoints/DTOs and WebSocket events from `api-contract.md`.
2. `GET /providers` with enabled/status/supports/rate-limit metadata.
3. An agreed entity ownership model — see `decisions.md`.
4. Explicit error codes for validation, forbidden, rate limited, provider unavailable and job failed.
