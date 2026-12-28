**[Русский](whiteboard.md) · [🇺🇦 Українська](whiteboard.uk.md) · [🇬🇧 English](whiteboard.en.md)**

# 0xDash interactive whiteboard guide

The infinite `OsintWhiteboard` (`apps/web/src/components/whiteboard/osint-whiteboard.tsx`) is the analyst’s main workspace.

## Canvas navigation and controls

| Action | How to perform it |
|---|---|
| Pan | Middle mouse button, `Space + left click`, or the Hand tool (`H`) |
| Zoom | Mouse wheel zooms toward the cursor, or use `+` / `-` / `0` |
| Box selection | Left click on empty space in Select mode (`V`); `Shift` adds to the selection |
| Group dragging | Select several cards and drag any of them |
| Create an indicator | Double-click the background, use `+`, or `right click → Add indicator` |
| Quick paste | `Ctrl+V` automatically detects IPs, domains, emails, URLs, hashes, crypto wallets and phone numbers |
| Draw an arrow | Select a card and drag one of the **4 blue handles** on its edges. Drop on another card to link it, or on empty space to create a linked block |
| Edit or delete a link | Click the dashed manual arrow or right-click it (`Delete` removes it) |
| Free drawing | Use the Pencil tool (`P`), choose a color and use Clear above the bottom dock |
| Undo and redo | `Ctrl+Z` / `Ctrl+Y` (`Ctrl+Shift+Z`) |
| Command palette and search | `Ctrl+K` |
| Fit everything on screen | `F` |

## OSINT on the board

- **No automatic checks**: adding cards does not start checks on its own.
- **Check**: select a card and press **Check** for all suitable providers, or right-click to run **one provider**, such as `GeoIP`, `Nmap / TCP` or `VPN, proxy, Tor`.
- **Pivot Playbook**: the **Pivot** button in the card panel runs a deep check of the selected entity and its nearest neighbors, up to 5 nodes.
- **Clusters and confidence**: right-click a card or group to set confidence (`25% / 50% / 80% / 100%`) and group objects into a colored cluster.
- **Cross-case correlations**: if an indicator appears in other accessible investigations, the card shows an amber **`+N cases`** badge linking directly to the related board.
- **IOC Extractor**: use `right click canvas → Extract IOC from text…` (or `Ctrl+K`), paste a raw log/report, and 0xDash extracts IPs, domains, emails, URLs, hashes and wallets.
- **Files, EXIF and Reverse Image Search**: drag JPEG/PNG/PDF/DOCX/XLSX/PPTX onto the board or use `right click → File metadata`. The tool extracts SHA-256, MD5, EXIF (camera, software, dates), PDF/Office metadata and reverse image search links for Google Lens, Yandex Images, TinEye and Bing Visual. **GPS in EXIF** automatically creates a linked 2D/3D map.

## Geographic maps, analytics and layout

- **Map card (`2D | 3D`)**: CartoDB Dark Matter tiles, flat 2D and tilted 3D views, coordinate copying and an OpenStreetMap link.
- **Investigation map**: the map button in the right panel opens all board points on one 2D/3D world map with route arcs, a **distance calculator (Haversine)** and estimated flight and driving times.
- **Tidy**: the grid button in the right panel (`LayoutGrid`) arranges root entities, results, maps, related nodes and notes without overlap, then fits the view.
- Graph analytics
  - **Shortest path**: select 2 cards and press the branching icon (`GitBranch`) in the right panel. The path is highlighted in amber.
  - **Hub centrality**: the `Network` button highlights key nodes (`deg N`).
  - **3D relationship graph**: the `Box` button opens an interactive 3D graph with 360° rotation. Click a node to focus it on the 2D board.
- **Version snapshots**: the `History` button saves named board checkpoints that can be restored in one click.
- **Export**: the `FileDown` button exports **Markdown (`.md`)**, **HTML/PDF for printing**, **STIX 2.1 CTI Bundle (`.json`)**, and the board as **SVG** or **JSON**.
