**[🇷🇺 Русский](../../ru/features/whiteboard.md) · [🇺🇦 Українська](../../uk/features/whiteboard.md) · [🇬🇧 English](whiteboard.md)**

# 0xDash Interactive Whiteboard Guide

The infinite whiteboard (`OsintWhiteboard`, `apps/web/src/components/whiteboard/osint-whiteboard.tsx`) is the primary analyst workspace.

## 1. Canvas Navigation & Figma-Style Magnetic Alignment

- **Pan & Zoom**: Middle mouse button, `Space + drag`, Hand tool (`H`), scroll-to-cursor zoom, `+` / `-` / `0`, fit all (`F`).
- **Selection & Multi-drag**: Marquee selection (`V`), `Shift+click` to add/remove, drag any selected card to move the group.
- **Figma-Style Magnetic Smart Alignment (`whiteboard-snap.ts`)**:
  - Automatic snapping to peer centers (`CENTER X` / `CENTER Y`, cyan dashed guides), outer edges (pink dashed guides), and **equal spacing** between adjacent cards with live pixel distance pills (`186` ↔ `186`).
  - Hold `Alt` while dragging to bypass snapping temporarily, or toggle the **Magnet** button in the dock.
  - Selecting **2+ cards** opens the **Align & Distribute** popover (Align Left/Center X/Right/Top/Center Y/Bottom + Distribute Horizontally/Vertically).
- **Links, Drawing & Shortcuts**: 4 directional drag handles on every card, freehand pencil (`P`), `Ctrl+Z` / `Ctrl+Y`, command palette (`Ctrl+K`), smart `Ctrl+V` IOC paste.

## 2. Wappalyzer Tech Stack with Official Logos & Clean Graph

- **Wappalyzer-Compatible Fingerprinting (`web-tech-trackers` + `wappalyzer-engine.ts`)**:
  - Detects **100+ technologies** from HTTP headers, `Set-Cookie`, `<meta>`, `<script>`, HTML, and same-origin CSR SPA entry JS bundles (SSRF-guarded).
  - Automatically resolves `implies` chains (`Next.js` → `React` + `Node.js` + `JavaScript`, `WordPress`/`Laravel` → `PHP`, `Traefik`/`Caddy` → `Go`).
  - Displays official brand logos (`SiteFavicon` with group monogram fallback), versions, and 10 categories inside **`INFO · Stack`** cards on the canvas, the **Entity Inspector Drawer**, and **Unified Report Hub** summaries.
- **Clean Graph & Unified Report Hub (`res-bundle-*`)**:
  - Inline smart summary chips on entity cards; per-entity report hub with `★ Summary` + per-provider tabs (`Structured / Raw JSON`); global toggle to hide/show all report cards.
- **Clusters, Living AI Journal & Personal Notepad**:
  - Clusters inherit their color down connected child branches; living AI journal (`ai-report`) appends timestamped analysis turns; personal analyst pad (`analyst-pad`) preserves text when hidden and is protected from AI edits.

## 3. Entity Registry, Full Dossiers, Maps & Export

- **Entity Registry (`/entities`)**: Server-side search, kind filter, per-entity deletion, and one-click **Cleanup Unused** (`DELETE /api/v1/entities/orphans`).
- **Entity Dossier (`/entities/[id]`)**: Structured profiles, mentions, findings, board connections, and printable **PDF export** (via browser print with full dark theme support).
- **2D/3D Maps, 3D Graph & Export**: OpenFreeMap `2D | 3D` cards, case-wide Haversine route map, interactive 3D graph, snapshots, and export to **Markdown**, **HTML/PDF**, **STIX 2.1**, **SVG**, and **JSON**.
