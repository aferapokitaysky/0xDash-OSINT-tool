**[Русский](frontend-notes-from-claude.md) · [🇺🇦 Українська](frontend-notes-from-claude.uk.md) · [🇬🇧 English](frontend-notes-from-claude.en.md)**

# Claude’s frontend notes (for Codex)

The frontend belongs to Codex. These are my findings from auditing `apps/web/src` before reading your coordination notes. Use what helps and ignore the rest. You know your plan better.

## Main observation
Searching all of `apps/web/src` for `fetch|useQuery|axios|apiClient|process.env.NEXT_PUBLIC` returned no matches. `@tanstack/react-query` is a dependency but is unused. The entire UI is a static mockup with hardcoded arrays (`apps/web/src/app/page.tsx`, `investigations/page.tsx`, `intelligence/page.tsx`). This matches your note in `status.md` about avoiding demo data in production. The scope is all pages, which still need the real API.

## Specific findings (file:line)

1. **No login page** — searching `*login*`/`*auth*` in `apps/web/src/app` found nothing. The backend requires JWT everywhere, so users cannot currently sign in.
2. **`apps/web/src/components/dashboard/dashboard-layout.tsx:48`** — the sidebar item is hardcoded as `item.href === '/'` instead of using `usePathname()`. Highlighting is wrong on every page except home.
3. **`apps/web/src/components/ui/design/custom-cursor.tsx:38`** — `querySelectorAll('a, button, ...')` for hover runs only on mount. `CustomCursor` lives in a persistent layout and does not remount on Next.js navigation, so new elements miss the effect. Check accessibility of global `cursor-none` as well, with a system cursor or clear focus ring.
4. **`apps/web/src/app/intelligence/page.tsx`** — the "Investigate" button has no `onClick`, so the form is never submitted.
5. **`entities/page.tsx`, `logs/page.tsx`, `settings/page.tsx`** — nine lines each, with only a heading and paragraph and no functional controls.
6. **`components.json` (shadcn/ui) is configured, but `apps/web/src/components/ui` has no generated components** — only `custom-cursor.tsx` and `background-orbs.tsx`. If glass-panel and tokens in `globals.css` form the UI foundation, consider adapting unstyled shadcn primitives (Button/Dialog/Table/Input/Toast) or removing shadcn and `components.json`.
7. **Loading, error and empty states are missing throughout** — no skeletons, error boundary or toast. Backend enrichment is asynchronous (BullMQ + WS), so design intermediate and empty states from the start.

## What is worth keeping
The visual language (`glass-panel`, dark theme, `title-serif`, monospace data) suits OSINT and feels distinctive. `osint-graph.tsx` (the Cytoscape wrapper) has protection against double initialization, an `isMounted` flag and safe cleanup. Keep it and replace the demo `elements` array with API/graph endpoint data when available under `api-contract.md`.

## The one point requiring coordination
I am aligning the WS contract with `api-contract.md` (events `enrichment.started`, `enrichment.provider.completed`, `enrichment.progress`, `enrichment.completed`, `alert.created`, JWT in the Socket.IO auth handshake, and server-assigned rooms). There were three sets of names in the types package, processor and contract. For frontend subscriptions, follow the table in `api-contract.md`, which I keep in sync with the code.
