import type { GraphEdge, GraphNode } from '@/lib/api';

export interface BoardLinkSuggestion {
  key: string;
  source: string;
  target: string;
  value: string;
  provider: string;
  field: string;
  fetchedAt: string;
}

/** Ищем только точные значения в результатах, не делая выводов о владельцах. */
export function suggestBoardLinks(nodes: GraphNode[], edges: GraphEdge[]): BoardLinkSuggestion[] {
  const allowed = new Set(['IP', 'DOMAIN', 'EMAIL', 'HASH', 'CRYPTO_WALLET']);
  const targets = new Map<string, GraphNode[]>();
  for (const node of nodes) {
    if (!allowed.has(node.kind)) continue;
    const value = node.label.trim().toLowerCase().replace(/\.$/, '');
    if (!value) continue;
    targets.set(value, [...(targets.get(value) ?? []), node]);
  }
  const existing = new Set(edges.flatMap((edge) => [`${edge.source}|${edge.target}`, `${edge.target}|${edge.source}`]));
  const suggestions = new Map<string, BoardLinkSuggestion>();
  function visit(value: unknown, field: string, source: GraphNode, provider: string, fetchedAt: string, depth: number) {
    if (depth > 8 || value == null) return;
    if (Array.isArray(value)) {
      for (const item of value.slice(0, 500)) visit(item, field, source, provider, fetchedAt, depth + 1);
      return;
    }
    if (typeof value === 'object') {
      for (const [key, item] of Object.entries(value).slice(0, 500)) visit(item, field ? `${field}.${key}` : key, source, provider, fetchedAt, depth + 1);
      return;
    }
    if (typeof value !== 'string') return;
    const normalized = value.trim().toLowerCase().replace(/\.$/, '');
    for (const target of targets.get(normalized) ?? []) {
      const pair = `${source.id}|${target.id}`;
      if (source.id === target.id || existing.has(pair)) continue;
      const key = `${pair}|${provider}|${field}|${normalized}|${fetchedAt}`;
      if (!suggestions.has(key)) suggestions.set(key, { key, source: source.id, target: target.id, value: target.label, provider, field, fetchedAt });
    }
  }
  for (const node of nodes) {
    for (const result of node.results ?? []) {
      if (result.status === 'OK') visit(result.data, '', node, result.provider, result.fetchedAt, 0);
    }
  }
  return Array.from(suggestions.values());
}
