import type { BoardMapCard, BoardNote, GraphEdge, GraphNode, ProviderResult } from '@/lib/api';

export type HandleSide = 'top' | 'right' | 'bottom' | 'left';

export interface CardGeometry {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AnchorResult {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  axis: 'horizontal' | 'vertical';
}

export function handlePosition(geom: CardGeometry, side: HandleSide): { x: number; y: number } {
  switch (side) {
    case 'top':
      return { x: geom.x + geom.w / 2, y: geom.y };
    case 'bottom':
      return { x: geom.x + geom.w / 2, y: geom.y + geom.h };
    case 'left':
      return { x: geom.x, y: geom.y + geom.h / 2 };
    case 'right':
      return { x: geom.x + geom.w, y: geom.y + geom.h / 2 };
  }
}

export type EdgeLayoutFlow = 'auto' | 'horizontal' | 'vertical';

export function bestAnchors(
  a: CardGeometry,
  b: CardGeometry,
  pad = 3,
  flow: EdgeLayoutFlow = 'auto',
): AnchorResult {
  const acx = a.x + a.w / 2;
  const acy = a.y + a.h / 2;
  const bcx = b.x + b.w / 2;
  const bcy = b.y + b.h / 2;
  const dx = bcx - acx;
  const dy = bcy - acy;

  const horizRightGap = b.x - (a.x + a.w);
  const horizLeftGap = a.x - (b.x + b.w);
  const vertDownGap = b.y - (a.y + a.h);
  const vertUpGap = a.y - (b.y + b.h);

  if (flow === 'vertical') {
    if (vertDownGap >= -8) {
      return { x1: acx, y1: a.y + a.h + pad, x2: bcx, y2: b.y - pad, axis: 'vertical' };
    }
    if (vertUpGap >= -8) {
      return { x1: acx, y1: a.y - pad, x2: bcx, y2: b.y + b.h + pad, axis: 'vertical' };
    }
  } else if (flow === 'horizontal') {
    if (horizRightGap >= -8) {
      return { x1: a.x + a.w + pad, y1: acy, x2: b.x - pad, y2: bcy, axis: 'horizontal' };
    }
    if (horizLeftGap >= -8) {
      return { x1: a.x - pad, y1: acy, x2: b.x + b.w + pad, y2: bcy, axis: 'horizontal' };
    }
  }

  // Auto mode: prefer the axis with a clear edge-to-edge gap so wide cards stacked vertically connect top/bottom cleanly
  const maxVertGap = Math.max(vertDownGap, vertUpGap);
  const maxHorizGap = Math.max(horizRightGap, horizLeftGap);
  if (maxVertGap >= 16 && maxHorizGap < 16) {
    return dy >= 0
      ? { x1: acx, y1: a.y + a.h + pad, x2: bcx, y2: b.y - pad, axis: 'vertical' }
      : { x1: acx, y1: a.y - pad, x2: bcx, y2: b.y + b.h + pad, axis: 'vertical' };
  }
  if (maxHorizGap >= 16 && maxVertGap < 16) {
    return dx >= 0
      ? { x1: a.x + a.w + pad, y1: acy, x2: b.x - pad, y2: bcy, axis: 'horizontal' }
      : { x1: a.x - pad, y1: acy, x2: b.x + b.w + pad, y2: bcy, axis: 'horizontal' };
  }

  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { x1: a.x + a.w + pad, y1: acy, x2: b.x - pad, y2: bcy, axis: 'horizontal' }
      : { x1: a.x - pad, y1: acy, x2: b.x + b.w + pad, y2: bcy, axis: 'horizontal' };
  }
  return dy >= 0
    ? { x1: acx, y1: a.y + a.h + pad, x2: bcx, y2: b.y - pad, axis: 'vertical' }
    : { x1: acx, y1: a.y - pad, x2: bcx, y2: b.y + b.h + pad, axis: 'vertical' };
}

export interface SmoothEdgeRoute {
  path: string;
  labelX: number;
  labelY: number;
}

/**
 * Computes smooth S-curved cubic Bezier paths for all visible edges with automatic
 * non-crossing port fan-out along card sides and exact midpoint label coordinates (t=0.5).
 */
export function computeSmoothBezierEdges(
  edges: Array<{ id: string; source: string; target: string }>,
  geometries: Record<string, CardGeometry>,
  flow: EdgeLayoutFlow = 'auto',
  pad = 3,
): Record<string, SmoothEdgeRoute> {
  type EdgeSlot = {
    edge: { id: string; source: string; target: string };
    a: CardGeometry;
    b: CardGeometry;
    sourceSide: HandleSide;
    targetSide: HandleSide;
    axis: 'horizontal' | 'vertical';
  };

  const slots: EdgeSlot[] = [];
  const sideBuckets = new Map<string, Array<{ edgeId: string; isSource: boolean; sortKey: number }>>();

  const addBucket = (cardId: string, side: HandleSide, edgeId: string, isSource: boolean, sortKey: number) => {
    const key = `${cardId}:${side}`;
    const list = sideBuckets.get(key) ?? [];
    list.push({ edgeId, isSource, sortKey });
    sideBuckets.set(key, list);
  };

  for (const edge of edges) {
    const a = geometries[edge.source];
    const b = geometries[edge.target];
    if (!a || !b || edge.source === edge.target) continue;
    const anchor = bestAnchors(a, b, pad, flow);
    let sourceSide: HandleSide;
    let targetSide: HandleSide;
    if (anchor.axis === 'horizontal') {
      if (anchor.x2 >= anchor.x1) {
        sourceSide = 'right';
        targetSide = 'left';
      } else {
        sourceSide = 'left';
        targetSide = 'right';
      }
    } else if (anchor.y2 >= anchor.y1) {
      sourceSide = 'bottom';
      targetSide = 'top';
    } else {
      sourceSide = 'top';
      targetSide = 'bottom';
    }
    slots.push({ edge, a, b, sourceSide, targetSide, axis: anchor.axis });
    const aSort = sourceSide === 'left' || sourceSide === 'right' ? b.y + b.h / 2 : b.x + b.w / 2;
    const bSort = targetSide === 'left' || targetSide === 'right' ? a.y + a.h / 2 : a.x + a.w / 2;
    addBucket(edge.source, sourceSide, edge.id, true, aSort);
    addBucket(edge.target, targetSide, edge.id, false, bSort);
  }

  // Sort each side bucket by neighbor coordinate so curves fan out without crossing
  const portIndexMap = new Map<string, { index: number; count: number }>();
  sideBuckets.forEach((list, key) => {
    list.sort((x, y) => x.sortKey - y.sortKey || x.edgeId.localeCompare(y.edgeId));
    list.forEach((entry, idx) => {
      portIndexMap.set(`${key}:${entry.edgeId}:${entry.isSource ? 's' : 't'}`, { index: idx, count: list.length });
    });
  });

  const portCoord = (card: CardGeometry, side: HandleSide, idx: number, count: number): { x: number; y: number } => {
    const isHoriz = side === 'left' || side === 'right';
    const span = isHoriz ? card.h : card.w;
    const usable = Math.max(0, span * 0.65);
    const step = count > 1 ? Math.min(12, usable / (count - 1)) : 0;
    const offset = (idx - (count - 1) / 2) * step;
    if (side === 'right') return { x: card.x + card.w + pad, y: card.y + card.h / 2 + offset };
    if (side === 'left') return { x: card.x - pad, y: card.y + card.h / 2 + offset };
    if (side === 'bottom') return { x: card.x + card.w / 2 + offset, y: card.y + card.h + pad };
    return { x: card.x + card.w / 2 + offset, y: card.y - pad };
  };

  const routes: Record<string, SmoothEdgeRoute> = {};
  for (const s of slots) {
    const sp = portIndexMap.get(`${s.edge.source}:${s.sourceSide}:${s.edge.id}:s`) ?? { index: 0, count: 1 };
    const tp = portIndexMap.get(`${s.edge.target}:${s.targetSide}:${s.edge.id}:t`) ?? { index: 0, count: 1 };
    const p1 = portCoord(s.a, s.sourceSide, sp.index, sp.count);
    const p2 = portCoord(s.b, s.targetSide, tp.index, tp.count);

    let cx1: number;
    let cy1: number;
    let cx2: number;
    let cy2: number;
    if (s.axis === 'horizontal') {
      const dist = Math.abs(p2.x - p1.x);
      const offset = Math.max(40, Math.min(160, dist * 0.48));
      const dir = s.sourceSide === 'right' ? 1 : -1;
      cx1 = p1.x + dir * offset;
      cy1 = p1.y;
      cx2 = p2.x - dir * offset;
      cy2 = p2.y;
    } else {
      const dist = Math.abs(p2.y - p1.y);
      const offset = Math.max(40, Math.min(160, dist * 0.48));
      const dir = s.sourceSide === 'bottom' ? 1 : -1;
      cx1 = p1.x;
      cy1 = p1.y + dir * offset;
      cx2 = p2.x;
      cy2 = p2.y - dir * offset;
    }

    const path = `M ${p1.x} ${p1.y} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${p2.x} ${p2.y}`;
    // Exact cubic Bezier midpoint at t = 0.5
    const labelX = 0.125 * p1.x + 0.375 * cx1 + 0.375 * cx2 + 0.125 * p2.x;
    const labelY = 0.125 * p1.y + 0.375 * cy1 + 0.375 * cy2 + 0.125 * p2.y;
    routes[s.edge.id] = { path, labelX, labelY };
  }

  return routes;
}

export function bezierPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  axis: 'horizontal' | 'vertical',
): string {
  if (axis === 'horizontal') {
    const dx = Math.abs(x2 - x1);
    const offset = Math.max(48, Math.min(160, dx * 0.45));
    const dir = x2 >= x1 ? 1 : -1;
    return `M ${x1} ${y1} C ${x1 + dir * offset} ${y1}, ${x2 - dir * offset} ${y2}, ${x2} ${y2}`;
  }
  const dy = Math.abs(y2 - y1);
  const offset = Math.max(48, Math.min(160, dy * 0.45));
  const dir = y2 >= y1 ? 1 : -1;
  return `M ${x1} ${y1} C ${x1} ${y1 + dir * offset}, ${x2} ${y2 - dir * offset}, ${x2} ${y2}`;
}

export function draftBezierFromHandle(
  source: CardGeometry,
  side: HandleSide,
  targetX: number,
  targetY: number,
): string {
  const start = handlePosition(source, side);
  const axis: 'horizontal' | 'vertical' = side === 'left' || side === 'right' ? 'horizontal' : 'vertical';
  return bezierPath(start.x, start.y, targetX, targetY, axis);
}

export function rectsIntersect(
  ax1: number,
  ay1: number,
  ax2: number,
  ay2: number,
  bx1: number,
  by1: number,
  bx2: number,
  by2: number,
): boolean {
  return ax1 <= bx2 && ax2 >= bx1 && ay1 <= by2 && ay2 >= by1;
}

export function hitTestCard(
  geometries: Record<string, CardGeometry>,
  worldX: number,
  worldY: number,
  excludeId?: string,
): string | null {
  for (const g of Object.values(geometries)) {
    if (g.id === excludeId) continue;
    if (worldX >= g.x && worldX <= g.x + g.w && worldY >= g.y && worldY <= g.y + g.h) {
      return g.id;
    }
  }
  return null;
}

export function strokeToSvgPath(points: Array<[number, number]>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0][0]} ${points[0][1]} L ${points[0][0] + 0.5} ${points[0][1] + 0.5}`;
  let d = `M ${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const mx = (points[i][0] + points[i + 1][0]) / 2;
    const my = (points[i][1] + points[i + 1][1]) / 2;
    d += ` Q ${points[i][0]} ${points[i][1]}, ${mx} ${my}`;
  }
  const last = points[points.length - 1];
  return `${d} L ${last[0]} ${last[1]}`;
}

export function extractCoords(data: unknown): { lat: number; lon: number; label?: string } | null {
  if (!data || typeof data !== 'object') return null;
  const obj = data as Record<string, unknown>;
  const loc = obj.location as Record<string, unknown> | undefined;
  const rawLat = obj.latitude ?? obj.lat ?? loc?.latitude;
  const rawLon = obj.longitude ?? obj.lon ?? obj.lng ?? loc?.longitude;
  if (
    rawLat === null || rawLat === undefined || rawLat === '' || typeof rawLat === 'boolean' ||
    rawLon === null || rawLon === undefined || rawLon === '' || typeof rawLon === 'boolean'
  ) {
    return null;
  }
  const lat = Number(rawLat);
  const lon = Number(rawLon);
  if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat !== 0 || lon !== 0)) {
    const parts = [obj.city, obj.region, obj.country_name ?? obj.country].filter(
      (v): v is string => typeof v === 'string' && v.length > 0,
    );
    return { lat, lon, label: parts.join(', ') || `${lat.toFixed(4)}, ${lon.toFixed(4)}` };
  }
  return null;
}

export function flattenEntries(data: unknown, prefix = '', depth = 0): Array<[string, string]> {
  if (data === null || data === undefined) return [];
  if (depth > 2) return [[prefix || 'value', typeof data === 'object' ? JSON.stringify(data) : String(data)]];
  if (Array.isArray(data)) {
    if (data.length === 0) return [];
    if (data.every((item) => typeof item !== 'object' || item === null)) {
      return [[prefix || 'items', data.slice(0, 12).join(', ') + (data.length > 12 ? ` (+${data.length - 12})` : '')]];
    }
    return data.slice(0, 8).flatMap((item, idx) => flattenEntries(item, prefix ? `${prefix}[${idx}]` : `[${idx}]`, depth + 1));
  }
  if (typeof data === 'object') {
    const entries: Array<[string, string]> = [];
    for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
      if (v === null || v === undefined || v === '') continue;
      const key = prefix ? `${prefix}.${k}` : k;
      if (typeof v === 'object') {
        entries.push(...flattenEntries(v, key, depth + 1));
      } else {
        entries.push([key, String(v)]);
      }
      if (entries.length >= 40) break;
    }
    return entries;
  }
  return [[prefix || 'value', String(data)]];
}

export const CARD_DIMS = {
  entity: { w: 244, h: 72 },
  result: { w: 320, h: 292 },
  map: { w: 300, h: 225 },
  note: { w: 256, h: 168 },
} as const;

export function computeAutoLayout(params: {
  nodes: GraphNode[];
  edges: GraphEdge[];
  resultCards: Array<{ id: string; entityId: string; result: ProviderResult }>;
  allMaps: BoardMapCard[];
  notes: BoardNote[];
  hiddenIds: string[];
}): Record<string, { x: number; y: number }> {
  return computeTidyLayout({
    nodes: params.nodes,
    edges: params.edges,
    resultCards: params.resultCards,
    allMaps: params.allMaps,
    notes: params.notes,
    hiddenIds: params.hiddenIds,
  });
}

export function edgeExists(edges: GraphEdge[], source: string, target: string): boolean {
  return edges.some((e) => e.source === source && e.target === target);
}

export function addUniqueEdge(edges: GraphEdge[], source: string, target: string, relation = 'linked'): GraphEdge[] {
  if (!source || !target || source === target || edgeExists(edges, source, target)) return edges;
  return [...edges, { id: `m-${source}-${target}-${Date.now()}`, source, target, relation }];
}

export interface OsintQueryLink {
  label: string;
  query: string;
  url: string;
}

export function buildOsintQueries(kind: string, rawValue: string): OsintQueryLink[] {
  const v = rawValue.trim();
  const enc = encodeURIComponent(v);
  const quoted = encodeURIComponent(`"${v}"`);

  switch (kind) {
    case 'DOMAIN':
      return [
        { label: 'Google: индексированные страницы', query: `site:${v}`, url: `https://www.google.com/search?q=${encodeURIComponent(`site:${v}`)}` },
        { label: 'Google: публичные документы (PDF/DOCX)', query: `site:${v} (filetype:pdf OR filetype:docx OR filetype:xlsx)`, url: `https://www.google.com/search?q=${encodeURIComponent(`site:${v} (filetype:pdf OR filetype:docx OR filetype:xlsx)`)}` },
        { label: 'Google: субдомены', query: `site:*.${v} -www.${v}`, url: `https://www.google.com/search?q=${encodeURIComponent(`site:*.${v} -www.${v}`)}` },
        { label: 'crt.sh (SSL-сертификаты)', query: `%.${v}`, url: `https://crt.sh/?q=%25.${enc}` },
        { label: 'Wayback Machine (архив)', query: `web/*/${v}`, url: `https://web.archive.org/web/*/${enc}` },
        { label: 'Shodan (хосты домена)', query: `hostname:${v}`, url: `https://www.shodan.io/search?query=${encodeURIComponent(`hostname:${v}`)}` },
        { label: 'VirusTotal', query: v, url: `https://www.virustotal.com/gui/domain/${enc}` },
        { label: 'GitHub упоминания', query: `"${v}"`, url: `https://github.com/search?q=${quoted}&type=code` },
      ];
    case 'IP':
      return [
        { label: 'Shodan Host', query: v, url: `https://www.shodan.io/host/${enc}` },
        { label: 'Censys Host', query: v, url: `https://search.censys.io/hosts/${enc}` },
        { label: 'VirusTotal IP', query: v, url: `https://www.virustotal.com/gui/ip-address/${enc}` },
        { label: 'AbuseIPDB', query: v, url: `https://www.abuseipdb.com/check/${enc}` },
        { label: 'BGP.he.net (ASN/маршруты)', query: v, url: `https://bgp.he.net/ip/${enc}` },
        { label: 'Google упоминания', query: `"${v}"`, url: `https://www.google.com/search?q=${quoted}` },
      ];
    case 'EMAIL':
      return [
        { label: 'Google точное совпадение', query: `"${v}"`, url: `https://www.google.com/search?q=${quoted}` },
        { label: 'DuckDuckGo поиск', query: `"${v}"`, url: `https://duckduckgo.com/?q=${quoted}` },
        { label: 'GitHub упоминания', query: `"${v}"`, url: `https://github.com/search?q=${quoted}` },
        { label: 'HaveIBeenPwned', query: v, url: `https://haveibeenpwned.com/` },
      ];
    case 'USERNAME':
      return [
        { label: 'Google точное совпадение', query: `"${v}"`, url: `https://www.google.com/search?q=${quoted}` },
        { label: 'GitHub профиль', query: v, url: `https://github.com/${enc}` },
        { label: 'Reddit профиль', query: v, url: `https://www.reddit.com/user/${enc}` },
        { label: 'DuckDuckGo упоминания', query: `"${v}"`, url: `https://duckduckgo.com/?q=${quoted}` },
      ];
    case 'CRYPTO_WALLET':
      return [
        ...(v.startsWith('0x')
          ? [{ label: 'Etherscan', query: v, url: `https://etherscan.io/address/${enc}` }]
          : v.startsWith('T')
          ? [{ label: 'TronScan', query: v, url: `https://tronscan.org/#/address/${enc}` }]
          : [{ label: 'Blockstream (BTC)', query: v, url: `https://blockstream.info/address/${enc}` }]),
        { label: 'Google упоминания адреса', query: `"${v}"`, url: `https://www.google.com/search?q=${quoted}` },
        { label: 'GitHub упоминания', query: `"${v}"`, url: `https://github.com/search?q=${quoted}` },
      ];
    default:
      return [
        { label: 'Google точное совпадение', query: `"${v}"`, url: `https://www.google.com/search?q=${quoted}` },
        { label: 'DuckDuckGo поиск', query: `"${v}"`, url: `https://duckduckgo.com/?q=${quoted}` },
        { label: 'Wayback Machine', query: v, url: `https://web.archive.org/web/*/${enc}` },
      ];
  }
}

export interface ExtractedIoc {
  kind: 'IP' | 'EMAIL' | 'URL' | 'DOMAIN' | 'HASH' | 'CRYPTO_WALLET';
  value: string;
}

export function extractIocsFromText(rawText: string): ExtractedIoc[] {
  const seen = new Set<string>();
  const out: ExtractedIoc[] = [];
  const push = (kind: ExtractedIoc['kind'], value: string) => {
    const clean = value.trim().replace(/[),.;:]+$/, '');
    const key = `${kind}:${clean.toLowerCase()}`;
    if (!clean || seen.has(key)) return;
    seen.add(key);
    out.push({ kind, value: clean });
  };

  for (const val of rawText.match(/https?:\/\/[^\s"'<>]+/gi) ?? []) push('URL', val);
  for (const val of rawText.match(/\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g) ?? []) push('EMAIL', val);
  for (const val of rawText.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) ?? []) {
    const octets = val.split('.').map(Number);
    if (octets.every((n) => n >= 0 && n <= 255)) push('IP', val);
  }
  for (const val of rawText.match(/\b(?:bc1[a-zA-HJ-NP-Z0-9]{25,62}|0x[a-fA-F0-9]{40}|[13][a-km-zA-HJ-NP-Z1-9]{25,34}|T[1-9A-HJ-NP-Za-km-z]{33})\b/g) ?? []) {
    push('CRYPTO_WALLET', val);
  }
  for (const val of rawText.match(/\b(?:[a-fA-F0-9]{64}|[a-fA-F0-9]{40}|[a-fA-F0-9]{32})\b/g) ?? []) {
    if (!seen.has(`CRYPTO_WALLET:${val.toLowerCase()}`)) push('HASH', val);
  }
  for (const m of rawText.match(/\b(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+(?:com|net|org|io|ru|ua|de|nl|uk|info|biz|xyz|co|me|dev|app|ai|gov|edu)\b/gi) ?? []) {
    const val = m.toLowerCase();
    const inEmail = out.some((item) => item.kind === 'EMAIL' && item.value.toLowerCase().endsWith(`@${val}`));
    if (!inEmail) push('DOMAIN', val);
  }

  return out.slice(0, 60);
}

/**
 * Undirected BFS shortest path between two nodes on the whiteboard.
 */
export function findShortestPath(
  edges: Array<{ id: string; source: string; target: string }>,
  startId: string,
  endId: string,
): { nodeIds: string[]; edgeIds: string[] } | null {
  if (!startId || !endId) return null;
  if (startId === endId) return { nodeIds: [startId], edgeIds: [] };

  const adj = new Map<string, Array<{ next: string; edgeId: string }>>();
  for (const e of edges) {
    if (!adj.has(e.source)) adj.set(e.source, []);
    if (!adj.has(e.target)) adj.set(e.target, []);
    adj.get(e.source)!.push({ next: e.target, edgeId: e.id });
    adj.get(e.target)!.push({ next: e.source, edgeId: e.id });
  }

  const visited = new Set<string>([startId]);
  const prev = new Map<string, { parent: string; edgeId: string }>();
  const queue: string[] = [startId];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const { next, edgeId } of adj.get(cur) ?? []) {
      if (visited.has(next)) continue;
      visited.add(next);
      prev.set(next, { parent: cur, edgeId });
      if (next === endId) {
        const nodeIds: string[] = [endId];
        const edgeIds: string[] = [];
        let trace = endId;
        while (trace !== startId) {
          const step = prev.get(trace)!;
          edgeIds.push(step.edgeId);
          nodeIds.push(step.parent);
          trace = step.parent;
        }
        nodeIds.reverse();
        edgeIds.reverse();
        return { nodeIds, edgeIds };
      }
      queue.push(next);
    }
  }
  return null;
}

/**
 * Computes degree centrality for all nodes to highlight key investigation hubs.
 */
export function computeDegreeCentrality(
  nodeIds: string[],
  edges: Array<{ source: string; target: string }>,
): { degrees: Record<string, number>; maxDegree: number; hubs: string[] } {
  const degrees: Record<string, number> = {};
  for (const id of nodeIds) degrees[id] = 0;
  for (const e of edges) {
    degrees[e.source] = (degrees[e.source] ?? 0) + 1;
    degrees[e.target] = (degrees[e.target] ?? 0) + 1;
  }
  let maxDegree = 0;
  for (const id of Object.keys(degrees)) {
    if (degrees[id] > maxDegree) maxDegree = degrees[id];
  }
  const threshold = Math.max(2, Math.ceil(maxDegree * 0.7));
  const hubs = Object.keys(degrees)
    .filter((id) => degrees[id] >= threshold)
    .sort((a, b) => degrees[b] - degrees[a]);
  return { degrees, maxDegree, hubs };
}

/** Радиальные кольца по расстоянию в графе с учётом габаритов карточек. */
export function computeRadialLayout(
  nodeIds: string[],
  edges: Array<{ source: string; target: string }>,
  centerId?: string,
  dimensions: Record<string, { w: number; h: number }> = {},
): Record<string, { x: number; y: number }> {
  const out: Record<string, { x: number; y: number }> = {};
  if (!nodeIds.length) return out;
  const idSet = new Set(nodeIds);
  const relevant = edges.filter((edge) => idSet.has(edge.source) && idSet.has(edge.target) && edge.source !== edge.target);
  const centrality = computeDegreeCentrality(nodeIds, relevant);
  const root = centerId && idSet.has(centerId) ? centerId : centrality.hubs[0] ?? nodeIds[0];
  const adjacency = new Map(nodeIds.map((id) => [id, new Set<string>()]));
  for (const edge of relevant) {
    adjacency.get(edge.source)!.add(edge.target);
    adjacency.get(edge.target)!.add(edge.source);
  }
  const depth = new Map<string, number>([[root, 0]]);
  const queue = [root];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    for (const neighbor of Array.from(adjacency.get(id) ?? []).sort()) {
      if (!depth.has(neighbor)) { depth.set(neighbor, depth.get(id)! + 1); queue.push(neighbor); }
    }
  }
  const maxDepth = Math.max(...Array.from(depth.values()));
  for (const id of nodeIds) if (!depth.has(id)) depth.set(id, maxDepth + 1);
  const rings = new Map<number, string[]>();
  for (const id of nodeIds) {
    const level = depth.get(id)!;
    rings.set(level, [...(rings.get(level) ?? []), id]);
  }
  const size = (id: string) => dimensions[id] ?? CARD_DIMS.entity;
  const center = { x: 640, y: 520 };
  let previousRadius = 0;
  let previousHalfDiagonal = Math.hypot(size(root).w, size(root).h) / 2;
  out[root] = { x: Math.round(center.x - size(root).w / 2), y: Math.round(center.y - size(root).h / 2) };
  for (const [level, unsorted] of Array.from(rings.entries()).sort((a, b) => a[0] - b[0])) {
    if (level === 0) continue;
    const ids = unsorted.slice().sort();
    const halfDiagonal = Math.max(...ids.map((id) => Math.hypot(size(id).w, size(id).h) / 2));
    const minimumCircumference = ids.length > 1 ? (halfDiagonal * 2 + 36) / (2 * Math.sin(Math.PI / ids.length)) : 0;
    const radius = Math.max(previousRadius + previousHalfDiagonal + halfDiagonal + 54, minimumCircumference);
    ids.forEach((id, index) => {
      const angle = -Math.PI / 2 + (level - 1) * Math.PI / 2 + index * Math.PI * 2 / ids.length;
      out[id] = { x: Math.round(center.x + Math.cos(angle) * radius - size(id).w / 2), y: Math.round(center.y + Math.sin(angle) * radius - size(id).h / 2) };
    });
    previousRadius = radius;
    previousHalfDiagonal = halfDiagonal;
  }
  return out;
}

/** Компактные сетки кластеров и отдельных связных частей. */
export function computeClusterLayout(
  nodeIds: string[],
  clusters: Array<{ id: string; cardIds: string[] }>,
  edges: Array<{ source: string; target: string }> = [],
  dimensions: Record<string, { w: number; h: number }> = {},
): Record<string, { x: number; y: number }> {
  const out: Record<string, { x: number; y: number }> = {};
  const remaining = new Set(nodeIds);
  const groups: string[][] = [];
  for (const cluster of clusters) {
    const members = cluster.cardIds.filter((id) => remaining.delete(id));
    if (members.length) groups.push(members);
  }
  const adjacency = new Map(Array.from(remaining).map((id) => [id, new Set<string>()]));
  for (const edge of edges) {
    if (adjacency.has(edge.source) && adjacency.has(edge.target) && edge.source !== edge.target) {
      adjacency.get(edge.source)!.add(edge.target);
      adjacency.get(edge.target)!.add(edge.source);
    }
  }
  const isolated: string[] = [];
  while (remaining.size) {
    const seed = remaining.values().next().value as string;
    remaining.delete(seed);
    const members = [seed];
    for (let i = 0; i < members.length; i++) {
      for (const neighbor of Array.from(adjacency.get(members[i]) ?? []).sort()) {
        if (remaining.delete(neighbor)) members.push(neighbor);
      }
    }
    if (members.length === 1) isolated.push(seed);
    else groups.push(members);
  }
  if (isolated.length) groups.push(isolated);
  let groupX = 80;
  let groupY = 80;
  let rowHeight = 0;
  groups.forEach((members, groupIndex) => {
    if (groupIndex > 0 && groupIndex % 2 === 0) {
      groupX = 80;
      groupY += rowHeight + 100;
      rowHeight = 0;
    }
    const columns = members.length <= 2 ? 1 : Math.ceil(Math.sqrt(members.length));
    const size = (id: string) => dimensions[id] ?? CARD_DIMS.entity;
    const cellWidth = Math.max(...members.map((id) => size(id).w)) + 48;
    const cellHeight = Math.max(...members.map((id) => size(id).h)) + 48;
    members.forEach((id, index) => {
      out[id] = { x: groupX + index % columns * cellWidth, y: groupY + Math.floor(index / columns) * cellHeight };
    });
    rowHeight = Math.max(rowHeight, Math.ceil(members.length / columns) * cellHeight);
    groupX += columns * cellWidth + 100;
  });
  return out;
}

/**
 * Great-circle Haversine distance between two lat/lon coordinates in kilometers.
 */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(1));
}

export function estimateTravelTimes(km: number): { flightHours: number; driveHours: number } {
  // Commercial jet ~850 km/h (+0.5h takeoff/landing), car ~80 km/h
  const flightHours = km < 10 ? 0 : Number((km / 850 + 0.5).toFixed(1));
  const driveHours = Number((km / 80).toFixed(1));
  return { flightHours, driveHours };
}

/**
 * Иерархическая древовидная раскладка (сверху вниз или слева направо):
 * — orientation='vertical' (сверху ↓ вниз): главный блок сверху по центру, ниже рядом его ветки, ещё ниже — их ветки.
 * — orientation='horizontal' (слева → направо): главный блок слева по центру, справа столбцом его ветки, ещё правее — их ветки.
 * — Видимые карточки отчётов и карт собираются в компактную многострочную сетку под деревом (не в бесконечную линию).
 */
export function computeCascadeTreeLayout(params: {
  nodes: Array<{ id: string; kind: string }>;
  edges: Array<{ source: string; target: string }>;
  resultCards: Array<{ id: string; entityId: string }>;
  allMaps: Array<{ id: string; sourceNodeId?: string }>;
  notes: Array<{ id: string }>;
  hiddenIds: string[];
  rootId?: string;
  orientation?: 'horizontal' | 'vertical';
  fixedPositions?: Record<string, { x: number; y: number }>;
  dimensions?: Record<string, { w: number; h: number }>;
}): Record<string, { x: number; y: number }> {
  const orientation = params.orientation ?? 'horizontal';
  const hidden = new Set(params.hiddenIds);
  const nodes = params.nodes.filter((node) => !hidden.has(node.id));
  const byId = new Map(nodes.map((node) => [node.id, node]));

  const outgoing = new Map(nodes.map((node) => [node.id, new Set<string>()]));
  const undirected = new Map(nodes.map((node) => [node.id, new Set<string>()]));
  for (const edge of params.edges) {
    if (!byId.has(edge.source) || !byId.has(edge.target) || edge.source === edge.target) continue;
    outgoing.get(edge.source)!.add(edge.target);
    undirected.get(edge.source)!.add(edge.target);
    undirected.get(edge.target)!.add(edge.source);
  }

  const results = new Map<string, typeof params.resultCards>();
  for (const card of params.resultCards) {
    if (hidden.has(card.id) || !byId.has(card.entityId)) continue;
    results.set(card.entityId, [...(results.get(card.entityId) ?? []), card]);
  }
  const resultOwner = new Map(params.resultCards.map((card) => [card.id, card.entityId]));
  const maps = new Map<string, typeof params.allMaps>();
  for (const map of params.allMaps) {
    if (hidden.has(map.id)) continue;
    const owner = map.sourceNodeId && (byId.has(map.sourceNodeId) ? map.sourceNodeId : resultOwner.get(map.sourceNodeId));
    if (owner && byId.has(owner)) maps.set(owner, [...(maps.get(owner) ?? []), map]);
  }

  const sizeOf = (id: string, kind: keyof typeof CARD_DIMS) => {
    const measured = params.dimensions?.[id];
    return measured && measured.w > 0 && measured.h > 0 ? measured : CARD_DIMS[kind];
  };

  const kinds = new Map<string, keyof typeof CARD_DIMS>();
  nodes.forEach((node) => kinds.set(node.id, 'entity'));
  params.resultCards.filter((card) => !hidden.has(card.id)).forEach((card) => kinds.set(card.id, 'result'));
  params.allMaps.filter((map) => !hidden.has(map.id)).forEach((map) => kinds.set(map.id, 'map'));
  params.notes.filter((note) => !hidden.has(note.id)).forEach((note) => kinds.set(note.id, 'note'));

  const output: Record<string, { x: number; y: number }> = {};
  const occupied: RectBox[] = [];
  const fixed = params.fixedPositions ?? {};
  for (const [id, position] of Object.entries(fixed)) {
    const kind = kinds.get(id);
    if (!kind || !Number.isFinite(position.x) || !Number.isFinite(position.y)) continue;
    const size = sizeOf(id, kind);
    output[id] = { x: Math.round(position.x), y: Math.round(position.y) };
    occupied.push({ x: output[id].x, y: output[id].y, w: size.w, h: size.h });
  }

  function commit(id: string, desiredX: number, desiredY: number) {
    if (output[id]) return;
    const kind = kinds.get(id);
    if (!kind) return;
    const size = sizeOf(id, kind);
    const rx = Math.round(desiredX);
    const ry = Math.round(desiredY);
    const candidate: RectBox = { x: rx, y: ry, w: size.w, h: size.h };
    const collides = occupied.some((b) => boxesOverlap(candidate, b, 20, 16));
    const finalPos = collides ? findFreeSpot({ x: rx, y: ry }, size.w, size.h, occupied, 24, 10, 'vertical') : { x: rx, y: ry };
    output[id] = finalPos;
    occupied.push({ ...finalPos, w: size.w, h: size.h });
  }

  const NODE_GAP_Y = 26;
  const NODE_GAP_X = 28;
  const COL_GAP_X = 148;
  const ROW_GAP_Y = 128;
  const COMPONENT_GAP_Y = 104;
  const START_X = 80;

  // Разбиваем сущности на связные компоненты; компонент с rootId (или самый крупный) идёт первым сверху
  const unseen = new Set(nodes.map((node) => node.id));
  const components: string[][] = [];
  while (unseen.size) {
    const seed = unseen.values().next().value as string;
    const comp: string[] = [];
    const queue = [seed];
    unseen.delete(seed);
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i];
      comp.push(id);
      for (const nb of Array.from(undirected.get(id) ?? [])) {
        if (unseen.delete(nb)) queue.push(nb);
      }
    }
    components.push(comp);
  }
  components.sort((a, b) => {
    const aHasRoot = params.rootId && a.includes(params.rootId) ? 1 : 0;
    const bHasRoot = params.rootId && b.includes(params.rootId) ? 1 : 0;
    if (aHasRoot !== bHasRoot) return bHasRoot - aHasRoot;
    return b.length - a.length;
  });

  const KIND_PRIORITY: Record<string, number> = {
    IP: 1,
    DOMAIN: 2,
    PERSON: 3,
    COMPANY: 4,
    CRYPTO_WALLET: 5,
    EMAIL: 6,
    PHONE: 7,
    USERNAME: 8,
    SOCIAL_PROFILE: 9,
    URL: 10,
    ASN: 11,
    HASH: 12,
  };

  let cursorY = 80;

  for (const component of components) {
    // 1. Выбираем главный (корневой) блок компонента
    let root: string;
    if (params.rootId && component.includes(params.rootId)) {
      root = params.rootId;
    } else {
      const score = (id: string) => {
        const deg = undirected.get(id)?.size ?? 0;
        const outDeg = outgoing.get(id)?.size ?? 0;
        return deg * 10 + outDeg * 3;
      };
      const maxScore = Math.max(...component.map(score));
      const top = component.filter((id) => score(id) === maxScore);
      const distanceTotal = (start: string) => {
        const dist = new Map<string, number>([[start, 0]]);
        const q = [start];
        for (let i = 0; i < q.length; i++) {
          for (const nb of Array.from(undirected.get(q[i]) ?? [])) {
            if (!dist.has(nb)) {
              dist.set(nb, dist.get(q[i])! + 1);
              q.push(nb);
            }
          }
        }
        return Array.from(dist.values()).reduce((s, d) => s + d, 0);
      };
      root = top.slice(0, 80).reduce((best, id) => {
        const db = distanceTotal(best);
        const di = distanceTotal(id);
        if (di !== db) return di < db ? id : best;
        const pb = KIND_PRIORITY[byId.get(best)?.kind ?? ''] ?? 99;
        const pi = KIND_PRIORITY[byId.get(id)?.kind ?? ''] ?? 99;
        return pi < pb ? id : best;
      }, top[0]);
    }

    // 2. Строим остовное дерево BFS от корня (приоритет исходящих связей)
    const infoOwners = new Set((params.notes as Array<{ kind?: string; sourceEntityId?: string }>)
      .filter((note) => note.kind === 'info-fact' && note.sourceEntityId && !hidden.has((note as { id?: string }).id ?? ''))
      .map((note) => note.sourceEntityId));
    const peers = !params.rootId && component.length > 1 && component.every((id) =>
      byId.get(id)?.kind === byId.get(root)?.kind && (infoOwners.has(id) || results.has(id) || maps.has(id)))
      ? component.slice().sort() : [root];
    const children = new Map<string, string[]>(component.map((id) => [id, []]));
    const depth = new Map<string, number>(peers.map((id) => [id, 0]));
    const visited = new Set<string>(peers);
    const bfsQueue: string[] = [...peers];

    for (let i = 0; i < bfsQueue.length; i++) {
      const parent = bfsQueue[i];
      const d = depth.get(parent)!;
      const outNbs = Array.from(outgoing.get(parent) ?? []);
      const allNbs = Array.from(undirected.get(parent) ?? []);
      const orderedNbs = [
        ...outNbs,
        ...allNbs.filter((nb) => !outgoing.get(parent)!.has(nb)),
      ];
      for (const nb of orderedNbs) {
        if (visited.has(nb)) continue;
        visited.add(nb);
        depth.set(nb, d + 1);
        children.get(parent)!.push(nb);
        bfsQueue.push(nb);
      }
    }

    // 3. Группируем детей каждого узла по типу сущности и глубине поддерева для визуальной чистоты
    const subtreeCount = new Map<string, number>();
    const countSubtree = (id: string): number => {
      const kids = children.get(id) ?? [];
      let total = 1;
      for (const k of kids) total += countSubtree(k);
      subtreeCount.set(id, total);
      return total;
    };
    peers.forEach(countSubtree);

    for (const [, kids] of Array.from(children.entries())) {
      kids.sort((a, b) => {
        const sa = subtreeCount.get(a) ?? 1;
        const sb = subtreeCount.get(b) ?? 1;
        const aHasKids = sa > 1 ? 0 : 1;
        const bHasKids = sb > 1 ? 0 : 1;
        if (aHasKids !== bHasKids) return aHasKids - bHasKids;
        const ka = KIND_PRIORITY[byId.get(a)?.kind ?? ''] ?? 99;
        const kb = KIND_PRIORITY[byId.get(b)?.kind ?? ''] ?? 99;
        if (ka !== kb) return ka - kb;
        return a.localeCompare(b);
      });
    }

    const maxDepth = Math.max(0, ...Array.from(depth.values()));
    let compBottom = cursorY;

    if (orientation === 'vertical') {
      // Сверху ↓ вниз: главный блок сверху по центру, ниже в ряд его ветки, ещё ниже — их ветки
      const rowMaxH = new Map<number, number>();
      for (const id of component) {
        const d = depth.get(id) ?? 0;
        const h = sizeOf(id, 'entity').h;
        rowMaxH.set(d, Math.max(rowMaxH.get(d) ?? CARD_DIMS.entity.h, h));
      }
      const rowY = new Map<number, number>();
      let runY = cursorY;
      for (let d = 0; d <= maxDepth; d++) {
        rowY.set(d, runY);
        runY += (rowMaxH.get(d) ?? CARD_DIMS.entity.h) + ROW_GAP_Y;
      }

      const subtreeWidth = new Map<string, number>();
      const measureWidth = (id: string): number => {
        const detailIds = [
          ...(params.notes as Array<{ id: string; kind?: string; sourceEntityId?: string }>)
            .filter((note) => note.kind === 'info-fact' && note.sourceEntityId === id && !hidden.has(note.id))
            .map((note) => ({ id: note.id, kind: 'note' as const })),
          ...(results.get(id) ?? []).map((card) => ({ id: card.id, kind: 'result' as const })),
          ...(maps.get(id) ?? []).map((map) => ({ id: map.id, kind: 'map' as const })),
        ];
        const detailWidth = detailIds.length
          ? Math.min(3, detailIds.length) * (Math.max(...detailIds.map((item) => sizeOf(item.id, item.kind).w)) + NODE_GAP_X) - NODE_GAP_X
          : 0;
        const ownW = Math.max(sizeOf(id, 'entity').w, detailWidth);
        const kids = children.get(id) ?? [];
        if (kids.length === 0) {
          subtreeWidth.set(id, ownW);
          return ownW;
        }
        const kidsTotal = kids.reduce((acc, k, idx) => acc + measureWidth(k) + (idx > 0 ? NODE_GAP_X : 0), 0);
        const total = Math.max(ownW, kidsTotal);
        subtreeWidth.set(id, total);
        return total;
      };
      peers.forEach(measureWidth);

      const placeVertical = (id: string, leftX: number) => {
        const d = depth.get(id) ?? 0;
        const ownW = sizeOf(id, 'entity').w;
        const bandW = subtreeWidth.get(id) ?? ownW;
        const nodeX = leftX + (bandW - ownW) / 2;
        commit(id, nodeX, rowY.get(d) ?? cursorY);

        const kids = children.get(id) ?? [];
        if (kids.length === 0) return;
        const kidsTotal = kids.reduce((acc, k, idx) => acc + (subtreeWidth.get(k) ?? sizeOf(k, 'entity').w) + (idx > 0 ? NODE_GAP_X : 0), 0);
        let childLeft = leftX + (bandW - kidsTotal) / 2;
        for (const k of kids) {
          const kw = subtreeWidth.get(k) ?? sizeOf(k, 'entity').w;
          placeVertical(k, childLeft);
          childLeft += kw + NODE_GAP_X;
        }
      };
      let rootLeft = START_X;
      for (const peer of peers) {
        placeVertical(peer, rootLeft);
        rootLeft += (subtreeWidth.get(peer) ?? sizeOf(peer, 'entity').w) + NODE_GAP_X;
      }
    } else {
      // Слева → направо: главный блок слева по центру, справа столбцом его ветки, ещё правее — их ветки
      const colMaxW = new Map<number, number>();
      for (const id of component) {
        const d = depth.get(id) ?? 0;
        const w = sizeOf(id, 'entity').w;
        colMaxW.set(d, Math.max(colMaxW.get(d) ?? CARD_DIMS.entity.w, w));
      }
      const colX = new Map<number, number>();
      let runX = START_X;
      for (let d = 0; d <= maxDepth; d++) {
        colX.set(d, runX);
        runX += (colMaxW.get(d) ?? CARD_DIMS.entity.w) + COL_GAP_X;
      }

      const subtreeHeight = new Map<string, number>();
      const measureHeight = (id: string): number => {
        const ownH = sizeOf(id, 'entity').h;
        const kids = children.get(id) ?? [];
        if (kids.length === 0) {
          subtreeHeight.set(id, ownH);
          return ownH;
        }
        const kidsTotal = kids.reduce((acc, k, idx) => acc + measureHeight(k) + (idx > 0 ? NODE_GAP_Y : 0), 0);
        const total = Math.max(ownH, kidsTotal);
        subtreeHeight.set(id, total);
        return total;
      };
      const totalCompH = peers.reduce((sum, peer, index) => sum + measureHeight(peer) + (index ? NODE_GAP_Y : 0), 0);

      const placeHorizontal = (id: string, topY: number) => {
        const d = depth.get(id) ?? 0;
        const ownH = sizeOf(id, 'entity').h;
        const bandH = subtreeHeight.get(id) ?? ownH;
        const nodeY = topY + (bandH - ownH) / 2;
        commit(id, colX.get(d) ?? START_X, nodeY);

        const kids = children.get(id) ?? [];
        if (kids.length === 0) return;
        const kidsTotal = kids.reduce((acc, k, idx) => acc + (subtreeHeight.get(k) ?? sizeOf(k, 'entity').h) + (idx > 0 ? NODE_GAP_Y : 0), 0);
        let childTop = topY + (bandH - kidsTotal) / 2;
        for (const k of kids) {
          const kh = subtreeHeight.get(k) ?? sizeOf(k, 'entity').h;
          placeHorizontal(k, childTop);
          childTop += kh + NODE_GAP_Y;
        }
      };
      let rootTop = cursorY;
      for (const peer of peers) {
        placeHorizontal(peer, rootTop);
        rootTop += (subtreeHeight.get(peer) ?? sizeOf(peer, 'entity').h) + NODE_GAP_Y;
      }
      compBottom = Math.max(compBottom, cursorY + totalCompH);
    }

    for (const id of component) {
      if (output[id]) compBottom = Math.max(compBottom, output[id].y + sizeOf(id, 'entity').h);
    }

    // 6. Видимые карточки отчётов, INFO-блоков и карт компонента — компактной многострочной сеткой под деревом
    const detailItems: Array<{ id: string; kind: 'result' | 'map' | 'note'; ownerX: number; ownerId: string }> = [];
    const infoNotesByOwner = new Map<string, Array<{ id: string }>>();
    for (const note of params.notes as Array<{ id: string; kind?: string; sourceEntityId?: string }>) {
      if (hidden.has(note.id) || output[note.id]) continue;
      if (note.kind === 'info-fact' && note.sourceEntityId && byId.has(note.sourceEntityId)) {
        infoNotesByOwner.set(note.sourceEntityId, [...(infoNotesByOwner.get(note.sourceEntityId) ?? []), note]);
      }
    }
    for (const id of component) {
      const ox = output[id]?.x ?? START_X;
      for (const infoNote of infoNotesByOwner.get(id) ?? []) detailItems.push({ id: infoNote.id, kind: 'note', ownerX: ox, ownerId: id });
      for (const card of results.get(id) ?? []) detailItems.push({ id: card.id, kind: 'result', ownerX: ox, ownerId: id });
      for (const map of maps.get(id) ?? []) detailItems.push({ id: map.id, kind: 'map', ownerX: ox, ownerId: id });
    }
    if (detailItems.length > 0) {
      const owners = component.filter((id) => detailItems.some((item) => item.ownerId === id))
        .sort((a, b) => orientation === 'horizontal'
          ? output[a].y - output[b].y || output[a].x - output[b].x
          : output[a].x - output[b].x || output[a].y - output[b].y);
      if (orientation === 'horizontal') {
        const detailX = Math.max(...component.map((id) => output[id].x + sizeOf(id, 'entity').w)) + COL_GAP_X;
        let nextY = cursorY;
        for (const owner of owners) {
          const items = detailItems.filter((item) => item.ownerId === owner);
          let y = Math.max(nextY, output[owner].y);
          for (const item of items) {
            commit(item.id, detailX, y);
            y = output[item.id].y + sizeOf(item.id, item.kind).h + NODE_GAP_Y;
            compBottom = Math.max(compBottom, y);
          }
          nextY = y + NODE_GAP_Y;
        }
      } else {
        const detailY = compBottom + ROW_GAP_Y;
        let nextX = START_X;
        for (const owner of owners) {
          const items = detailItems.filter((item) => item.ownerId === owner);
          const cellWidth = Math.max(...items.map((item) => sizeOf(item.id, item.kind).w)) + NODE_GAP_X;
          const cellHeight = Math.max(...items.map((item) => sizeOf(item.id, item.kind).h)) + NODE_GAP_Y;
          const columns = Math.min(3, items.length);
          const width = columns * cellWidth - NODE_GAP_X;
          const x = Math.max(nextX, output[owner].x + (sizeOf(owner, 'entity').w - width) / 2);
          items.forEach((item, index) => {
            commit(item.id, x + (index % columns) * cellWidth, detailY + Math.floor(index / columns) * cellHeight);
            compBottom = Math.max(compBottom, output[item.id].y + sizeOf(item.id, item.kind).h);
          });
          nextX = x + width + NODE_GAP_X;
        }
      }
    }

    cursorY = compBottom + COMPONENT_GAP_Y;
  }

  // Остаточные непривязанные карточки (например, заметки или карты без владельца)
  for (const [id, kind] of Array.from(kinds.entries())) {
    if (!output[id]) {
      commit(id, START_X, cursorY);
      const pos = output[id] as { x: number; y: number } | undefined;
      if (pos) cursorY = Math.max(cursorY, pos.y + sizeOf(id, kind).h + 44);
    }
  }

  return output;
}

/** Раскладка связных частей с учётом размеров и закреплённых карточек. */
export function computeTidyLayout(params: {
  nodes: Array<{ id: string; kind: string }>;
  edges: Array<{ source: string; target: string }>;
  resultCards: Array<{ id: string; entityId: string }>;
  allMaps: Array<{ id: string; sourceNodeId?: string }>;
  notes: Array<{ id: string }>;
  hiddenIds: string[];
  fixedPositions?: Record<string, { x: number; y: number }>;
  dimensions?: Record<string, { w: number; h: number }>;
}): Record<string, { x: number; y: number }> {
  const hidden = new Set(params.hiddenIds);
  const nodes = params.nodes.filter((node) => !hidden.has(node.id));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const adjacency = new Map(nodes.map((node) => [node.id, new Set<string>()]));
  for (const edge of params.edges) {
    if (!byId.has(edge.source) || !byId.has(edge.target) || edge.source === edge.target) continue;
    if (!adjacency.get(edge.source)!.has(edge.target)) {
      adjacency.get(edge.source)!.add(edge.target);
      adjacency.get(edge.target)!.add(edge.source);
    }
  }
  const results = new Map<string, typeof params.resultCards>();
  for (const card of params.resultCards) {
    if (hidden.has(card.id) || !byId.has(card.entityId)) continue;
    results.set(card.entityId, [...(results.get(card.entityId) ?? []), card]);
  }
  const resultOwner = new Map(params.resultCards.map((card) => [card.id, card.entityId]));
  const maps = new Map<string, typeof params.allMaps>();
  for (const map of params.allMaps) {
    if (hidden.has(map.id)) continue;
    const owner = map.sourceNodeId && (byId.has(map.sourceNodeId) ? map.sourceNodeId : resultOwner.get(map.sourceNodeId));
    if (owner && byId.has(owner)) maps.set(owner, [...(maps.get(owner) ?? []), map]);
  }
  const dimensions = (id: string, kind: keyof typeof CARD_DIMS) => {
    const measured = params.dimensions?.[id];
    return measured && measured.w > 0 && measured.h > 0 ? measured : CARD_DIMS[kind];
  };
  const output: Record<string, { x: number; y: number }> = {};
  const occupied: RectBox[] = [];
  const fixed = params.fixedPositions ?? {};
  const kinds = new Map<string, keyof typeof CARD_DIMS>();
  nodes.forEach((node) => kinds.set(node.id, 'entity'));
  params.resultCards.filter((card) => !hidden.has(card.id)).forEach((card) => kinds.set(card.id, 'result'));
  params.allMaps.filter((map) => !hidden.has(map.id)).forEach((map) => kinds.set(map.id, 'map'));
  params.notes.filter((note) => !hidden.has(note.id)).forEach((note) => kinds.set(note.id, 'note'));
  for (const [id, position] of Object.entries(fixed)) {
    const kind = kinds.get(id);
    if (!kind || !Number.isFinite(position.x) || !Number.isFinite(position.y)) continue;
    const size = dimensions(id, kind);
    output[id] = { x: position.x, y: position.y };
    occupied.push({ ...position, ...size });
  }
  function place(id: string, x: number, y: number) {
    if (output[id]) return;
    const kind = kinds.get(id);
    if (!kind) return;
    const size = dimensions(id, kind);
    const position = findFreeSpot({ x, y }, size.w, size.h, occupied, 36, 8, 'vertical');
    output[id] = position;
    occupied.push({ ...position, ...size });
  }
  type Block = { id: string; width: number; height: number; cards: Array<{ id: string; x: number; y: number }> };
  function blockFor(id: string): Block {
    const entity = dimensions(id, 'entity');
    return { id, width: entity.w, height: entity.h, cards: [{ id, x: 0, y: 0 }] };
  }
  const unseen = new Set(nodes.map((node) => node.id));
  let componentY = 80;
  while (unseen.size) {
    const seed = unseen.values().next().value as string;
    const component: string[] = [];
    const queue = [seed];
    unseen.delete(seed);
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i];
      component.push(id);
      for (const neighbor of Array.from(adjacency.get(id) ?? [])) if (unseen.delete(neighbor)) queue.push(neighbor);
    }
    const maxDegree = Math.max(...component.map((id) => adjacency.get(id)?.size ?? 0));
    const candidates = component.filter((id) => (adjacency.get(id)?.size ?? 0) === maxDegree).sort();
    // Среди одинаковых хабов выбираем ближайший к остальным узлам.
    const distanceTotal = (start: string) => {
      const distances = new Map<string, number>([[start, 0]]);
      const pending = [start];
      for (let i = 0; i < pending.length; i++) {
        for (const neighbor of Array.from(adjacency.get(pending[i]) ?? [])) {
          if (!distances.has(neighbor)) {
            distances.set(neighbor, distances.get(pending[i])! + 1);
            pending.push(neighbor);
          }
        }
      }
      return Array.from(distances.values()).reduce((sum, distance) => sum + distance, 0);
    };
    const root = candidates.slice(0, 120).reduce((best, id) => distanceTotal(id) < distanceTotal(best) ? id : best, candidates[0]);
    const levels: string[][] = [[root]];
    const visited = new Set([root]);
    for (let level = 0; level < levels.length; level++) {
      const next: string[] = [];
      for (const id of levels[level]) {
        const neighbors = Array.from(adjacency.get(id) ?? []).sort();
        for (const neighbor of neighbors) if (!visited.has(neighbor)) { visited.add(neighbor); next.push(neighbor); }
      }
      if (next.length) levels.push(next);
    }
    let x = 80;
    let bandY = componentY;
    let bandBottom = componentY;
    let componentBottom = componentY;
    const maxColumns = Math.max(3, Math.ceil(Math.sqrt(component.length * 1.5)));
    for (let levelIndex = 0; levelIndex < levels.length; levelIndex++) {
      if (levelIndex > 0 && levelIndex % maxColumns === 0) {
        x = 80;
        bandY = bandBottom + 80;
      }
      const blocks = levels[levelIndex].map(blockFor);
      const columnCount = Math.ceil(Math.sqrt(blocks.length / 1.5));
      const columns = Array.from({ length: columnCount }, () => ({ blocks: [] as Block[], width: 0, height: 0 }));
      // Распределяем соседей по колонкам, чтобы ветка не вытягивалась вниз.
      for (const block of blocks.slice().sort((a, b) => b.height - a.height || a.id.localeCompare(b.id))) {
        const column = columns.reduce((best, candidate) => candidate.height < best.height ? candidate : best);
        column.blocks.push(block);
        column.width = Math.max(column.width, block.width);
        column.height += block.height + 64;
      }
      let columnX = x;
      for (const column of columns) {
        let y = bandY;
        for (const block of column.blocks) {
          for (const card of block.cards) place(card.id, columnX + card.x, y + card.y);
          y += block.height + 64;
        }
        bandBottom = Math.max(bandBottom, y);
        componentBottom = Math.max(componentBottom, y);
        columnX += column.width + 100;
      }
      x = columnX;
    }
    // Отчёты, INFO-блоки и карты не должны перекрывать пути между основными сущностями.
    const infoNotesByOwner = new Map<string, Array<{ id: string }>>();
    for (const note of params.notes as Array<{ id: string; kind?: string; sourceEntityId?: string }>) {
      if (hidden.has(note.id) || output[note.id]) continue;
      if (note.kind === 'info-fact' && note.sourceEntityId && byId.has(note.sourceEntityId)) {
        infoNotesByOwner.set(note.sourceEntityId, [...(infoNotesByOwner.get(note.sourceEntityId) ?? []), note]);
      }
    }
    const detailsY = Math.max(componentBottom, ...component.map((id) => output[id].y + dimensions(id, 'entity').h)) + 72;
    const owners = component.slice().sort((a, b) => output[a].x - output[b].x || output[a].y - output[b].y || a.localeCompare(b));
    for (const owner of owners) {
      const details = [
        ...(infoNotesByOwner.get(owner) ?? []).map((note) => ({ id: note.id, kind: 'note' as const })),
        ...(results.get(owner) ?? []).map((card) => ({ id: card.id, kind: 'result' as const })),
        ...(maps.get(owner) ?? []).map((card) => ({ id: card.id, kind: 'map' as const })),
      ];
      for (const detail of details) {
        place(detail.id, output[owner].x, detailsY);
        componentBottom = Math.max(componentBottom, output[detail.id].y + dimensions(detail.id, detail.kind).h);
      }
    }
    componentY = componentBottom + 80;
  }
  for (const [id, kind] of Array.from(kinds.entries())) {
    if (!output[id]) {
      place(id, 80, componentY);
      const position = output[id] as { x: number; y: number };
      componentY = Math.max(componentY, position.y + dimensions(id, kind).h + 48);
    }
  }
  return output;
}

export interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function boxesOverlap(a: RectBox, b: RectBox, gapX: number, gapY = gapX): boolean {
  return !(
    a.x + a.w + gapX <= b.x ||
    b.x + b.w + gapX <= a.x ||
    a.y + a.h + gapY <= b.y ||
    b.y + b.h + gapY <= a.y
  );
}

/**
 * Finds the nearest collision-free coordinate starting from `desired`.
 * Supports:
 * - `'vertical'` / `'vertical-left'`: stack top-to-bottom first, wrapping rightward or leftward
 * - `'vertical-centered'` / `'vertical-left-centered'`: search symmetrically around `desired.y`
 *   (0, +1, -1, +2, -2, ...) so fan-out Bezier arrows stay balanced above & below the parent
 * - `'horizontal'`: fill left-to-right rows first
 */
export function findFreeSpot(
  desired: { x: number; y: number },
  w: number,
  h: number,
  occupied: RectBox[],
  gap = 36,
  maxPerLine = 4,
  direction: 'vertical' | 'vertical-left' | 'vertical-centered' | 'vertical-left-centered' | 'horizontal' = 'vertical',
): { x: number; y: number } {
  const gapX = Math.max(gap, 48);
  const gapY = gap;
  const stepX = w + gapX;
  const stepY = h + gapY;

  if (direction === 'vertical' || direction === 'vertical-left' || direction === 'vertical-centered' || direction === 'vertical-left-centered') {
    const colSign = direction === 'vertical-left' || direction === 'vertical-left-centered' ? -1 : 1;
    const isCentered = direction === 'vertical-centered' || direction === 'vertical-left-centered';
    const rowOffsets: number[] = [];
    if (isCentered) {
      rowOffsets.push(0);
      for (let r = 1; r <= maxPerLine; r++) {
        rowOffsets.push(r, -r);
      }
    } else {
      for (let r = 0; r < maxPerLine; r++) rowOffsets.push(r);
    }

    for (let col = 0; col < 16; col++) {
      for (const row of rowOffsets) {
        const candidate: RectBox = {
          x: Math.round(desired.x + colSign * col * stepX),
          y: Math.round(desired.y + row * stepY),
          w,
          h,
        };
        if (!occupied.some((b) => boxesOverlap(candidate, b, gapX - 8, gapY - 4))) {
          return { x: candidate.x, y: candidate.y };
        }
      }
    }
  } else {
    for (let row = 0; row < 40; row++) {
      for (let col = 0; col < maxPerLine; col++) {
        const candidate: RectBox = {
          x: Math.round(desired.x + col * stepX),
          y: Math.round(desired.y + row * stepY),
          w,
          h,
        };
        if (!occupied.some((b) => boxesOverlap(candidate, b, gapX - 8, gapY - 4))) {
          return { x: candidate.x, y: candidate.y };
        }
      }
    }
  }
  // При плотной доске продолжаем ниже всех существующих карточек.
  const bottom = occupied.reduce((max, box) => Math.max(max, box.y + box.h), desired.y);
  return { x: Math.round(desired.x), y: Math.round(bottom + gapY) };
}

function estimateEntityCardHeight(kind: string): number {
  if (kind === 'CRYPTO_WALLET' || kind === 'HASH' || kind === 'URL') return 138;
  return 112;
}

function estimateNoteCardSize(note: {
  w?: number;
  h?: number;
  kind?: string;
  body?: string;
  collapsed?: boolean;
}): { w: number; h: number } {
  const isInfoFact = note.kind === 'info-fact';
  const isAnalystPad = note.kind === 'analyst-pad';
  const isTextBlock = note.kind === 'text-block';
  const isAiReport = note.kind === 'ai-report';
  const isWorkspace = isAiReport || isAnalystPad || isTextBlock;
  const defaultW = isInfoFact ? 282 : isAnalystPad ? 520 : isTextBlock ? 460 : isAiReport ? 580 : CARD_DIMS.note.w;
  const defaultH = isInfoFact ? 150 : isTextBlock ? 320 : isWorkspace ? 420 : CARD_DIMS.note.h;
  const w = note.w ?? defaultW;
  const h = note.collapsed ? 44 : (note.h ?? defaultH);
  return { w, h };
}

/**
 * Preserves all user-saved / tidied card positions while placing any newly arrived
 * entities (including multi-hop crypto traces and UTXO input->tx->output graphs),
 * OSINT result cards, maps, and notes in symmetric centered fan-out columns beside
 * their parent/neighbor anchor with generous horizontal gutters for smooth Bezier arrows.
 */
export function resolvePositionsWithoutOverlap(params: {
  savedPositions: Record<string, { x: number; y: number }>;
  nodes: Array<{ id: string; kind: string }>;
  edges: Array<{ source: string; target: string }>;
  resultCards: Array<{ id: string; entityId: string }>;
  allMaps: Array<{ id: string; x?: number; y?: number; sourceNodeId?: string }>;
  notes: Array<{ id: string; x: number; y: number; w?: number; h?: number; kind?: string; body?: string; collapsed?: boolean }>;
  hiddenIds: string[];
}): Record<string, { x: number; y: number }> {
  const hidden = new Set(params.hiddenIds);
  const fallback = computeTidyLayout({
    nodes: params.nodes,
    edges: params.edges,
    resultCards: params.resultCards,
    allMaps: params.allMaps,
    notes: params.notes,
    hiddenIds: params.hiddenIds,
  });

  const out: Record<string, { x: number; y: number }> = {};
  const occupied: RectBox[] = [];
  const nodeById = new Map(params.nodes.map((n) => [n.id, n]));

  const register = (id: string, pos: { x: number; y: number }, w: number, h: number) => {
    out[id] = pos;
    occupied.push({ x: pos.x, y: pos.y, w, h });
  };

  // 1. Register all saved positions using realistic rendered card dimensions (so new cards never land on tall wallets/AI notes)
  for (const n of params.nodes) {
    if (hidden.has(n.id)) continue;
    const saved = params.savedPositions[n.id];
    if (saved) register(n.id, saved, CARD_DIMS.entity.w, estimateEntityCardHeight(n.kind));
  }
  for (const r of params.resultCards) {
    if (hidden.has(r.id)) continue;
    const saved = params.savedPositions[r.id];
    if (saved) register(r.id, saved, 344, CARD_DIMS.result.h);
  }
  for (const m of params.allMaps) {
    if (hidden.has(m.id)) continue;
    const saved = params.savedPositions[m.id];
    if (saved) register(m.id, saved, CARD_DIMS.map.w, CARD_DIMS.map.h);
  }
  for (const note of params.notes) {
    if (hidden.has(note.id)) continue;
    const saved = params.savedPositions[note.id] ?? (Number.isFinite(note.x) && Number.isFinite(note.y) ? { x: note.x, y: note.y } : undefined);
    if (saved) {
      const sz = estimateNoteCardSize(note);
      register(note.id, saved, sz.w, sz.h);
    }
  }

  // 2. Place NEW entity nodes via wave-batched BFS with symmetric vertical fan-out centering:
  //    - Wide 148px horizontal gutter gives smooth S-curve Bezier arrows + edge labels room to breathe
  //    - Outgoing siblings (anchor -> children) fan symmetrically around anchor's vertical center to the RIGHT
  //    - Incoming siblings (parents -> anchor, e.g. UTXO inputs -> tx) fan symmetrically to the LEFT
  const unplaced = new Set(params.nodes.filter((n) => !hidden.has(n.id) && !out[n.id]).map((n) => n.id));
  const BEZIER_GUTTER_X = 148;
  const ROW_GAP = 32;

  let progressed = true;
  while (progressed && unplaced.size > 0) {
    progressed = false;
    const outGroups = new Map<string, string[]>();
    const inGroups = new Map<string, string[]>();

    for (const id of Array.from(unplaced)) {
      const outEdge = params.edges.find((e) => e.target === id && out[e.source]);
      if (outEdge) {
        const list = outGroups.get(outEdge.source) ?? [];
        list.push(id);
        outGroups.set(outEdge.source, list);
        continue;
      }
      const inEdge = params.edges.find((e) => e.source === id && out[e.target]);
      if (inEdge) {
        const list = inGroups.get(inEdge.target) ?? [];
        list.push(id);
        inGroups.set(inEdge.target, list);
      }
    }

    const placeFanGroup = (anchorId: string, childIds: string[], side: 'right' | 'left') => {
      const anchor = out[anchorId];
      if (!anchor || childIds.length === 0) return;
      const anchorNode = nodeById.get(anchorId);
      const anchorH = anchorNode ? estimateEntityCardHeight(anchorNode.kind) : CARD_DIMS.entity.h;
      const anchorCenterY = anchor.y + anchorH / 2;

      const sorted = childIds
        .slice()
        .sort((a, b) => {
          const ka = nodeById.get(a)?.kind ?? '';
          const kb = nodeById.get(b)?.kind ?? '';
          return ka.localeCompare(kb) || a.localeCompare(b);
        });
      const heights = sorted.map((cid) => estimateEntityCardHeight(nodeById.get(cid)?.kind ?? ''));
      const totalH = heights.reduce((sum, h) => sum + h, 0) + Math.max(0, sorted.length - 1) * ROW_GAP;
      const targetX = side === 'right'
        ? anchor.x + CARD_DIMS.entity.w + BEZIER_GUTTER_X
        : anchor.x - CARD_DIMS.entity.w - BEZIER_GUTTER_X;
      const dir = side === 'right' ? 'vertical-centered' : 'vertical-left-centered';

      let cursorY = Math.round(anchorCenterY - totalH / 2);
      sorted.forEach((cid, idx) => {
        const h = heights[idx];
        const spot = findFreeSpot({ x: targetX, y: cursorY }, CARD_DIMS.entity.w, h, occupied, ROW_GAP, 8, dir);
        register(cid, spot, CARD_DIMS.entity.w, h);
        unplaced.delete(cid);
        cursorY = spot.y + h + ROW_GAP;
        progressed = true;
      });
    };

    outGroups.forEach((childIds, anchorId) => placeFanGroup(anchorId, childIds, 'right'));
    inGroups.forEach((childIds, anchorId) => placeFanGroup(anchorId, childIds, 'left'));
  }

  // Remaining disconnected new entities (not linked to any already-placed anchor)
  for (const id of Array.from(unplaced)) {
    const node = nodeById.get(id);
    if (!node) continue;
    const h = estimateEntityCardHeight(node.kind);
    const desired = fallback[id] ?? { x: 80, y: 80 };
    const spot = findFreeSpot(desired, CARD_DIMS.entity.w, h, occupied, ROW_GAP, 8, 'vertical');
    register(id, spot, CARD_DIMS.entity.w, h);
  }

  // 3. Place NEW result cards stacked cleanly beside/below their parent entity with Bezier clearance
  for (const r of params.resultCards) {
    if (hidden.has(r.id) || out[r.id]) continue;
    const existingSibling = params.resultCards.find((other) => other.entityId === r.entityId && out[other.id]);
    const parentPos = out[r.entityId];
    const parentKind = nodeById.get(r.entityId)?.kind ?? '';
    const parentH = estimateEntityCardHeight(parentKind);
    const hasChildEntities = params.edges.some((e) => e.source === r.entityId && out[e.target]);
    const desired = existingSibling
      ? { x: out[existingSibling.id].x, y: out[existingSibling.id].y }
      : parentPos
        ? hasChildEntities
          ? { x: parentPos.x, y: parentPos.y + parentH + 64 }
          : { x: parentPos.x + CARD_DIMS.entity.w + 132, y: Math.round(parentPos.y + parentH / 2 - CARD_DIMS.result.h / 2) }
        : (fallback[r.id] ?? { x: 440, y: 80 });
    const spot = findFreeSpot(
      desired,
      344,
      CARD_DIMS.result.h,
      occupied,
      hasChildEntities ? 28 : 40,
      hasChildEntities ? 3 : 4,
      hasChildEntities ? 'horizontal' : 'vertical',
    );
    register(r.id, spot, 344, CARD_DIMS.result.h);
  }

  // 4. Place NEW map cards cleanly centered beside their source card
  for (const m of params.allMaps) {
    if (hidden.has(m.id) || out[m.id]) continue;
    const parentPos = m.sourceNodeId ? out[m.sourceNodeId] : undefined;
    const parentW = m.sourceNodeId?.startsWith('res-') ? 344 : CARD_DIMS.entity.w;
    const parentH = m.sourceNodeId?.startsWith('res-')
      ? CARD_DIMS.result.h
      : estimateEntityCardHeight(nodeById.get(m.sourceNodeId ?? '')?.kind ?? '');
    const desired = parentPos
      ? { x: parentPos.x + parentW + 132, y: Math.round(parentPos.y + parentH / 2 - CARD_DIMS.map.h / 2) }
      : (fallback[m.id] ?? { x: m.x ?? 820, y: m.y ?? 120 });
    const spot = findFreeSpot(desired, CARD_DIMS.map.w, CARD_DIMS.map.h, occupied, 28, 4, 'vertical-centered');
    register(m.id, spot, CARD_DIMS.map.w, CARD_DIMS.map.h);
  }

  // 5. Place NEW notes cleanly without overlap
  for (const note of params.notes) {
    if (hidden.has(note.id) || out[note.id]) continue;
    const sz = estimateNoteCardSize(note);
    const desired = fallback[note.id] ?? { x: note.x, y: note.y };
    const spot = findFreeSpot(desired, sz.w, sz.h, occupied, 36, 4, 'horizontal');
    register(note.id, spot, sz.w, sz.h);
  }

  return out;
}
