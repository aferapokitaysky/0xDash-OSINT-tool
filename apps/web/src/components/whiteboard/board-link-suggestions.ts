import type { GraphEdge, GraphNode } from '@/lib/api';

export interface BoardLinkSuggestion {
  key: string;
  source: string;
  target: string;
  value: string;
  provider: string;
  field: string;
  fetchedAt: string;
  sharedValue?: string;
  supportingSource?: { provider: string; field: string; fetchedAt: string };
}

function normalizeCandidate(kind: string, value: string): string {
  const clean = value.trim();
  if (kind === 'DOMAIN') return clean.toLowerCase().replace(/\.$/, '');
  if (kind === 'HASH') return clean.toLowerCase();
  if (kind === 'CRYPTO_WALLET' && /^0x[0-9a-f]{40}$/i.test(clean)) return clean.toLowerCase();
  if (kind === 'EMAIL') {
    const at = clean.lastIndexOf('@');
    return at < 0 ? clean : `${clean.slice(0, at)}@${clean.slice(at + 1).toLowerCase()}`;
  }
  return clean;
}

/** Ищем только точные значения в результатах, не делая выводов о владельцах. */
export function suggestBoardLinks(nodes: GraphNode[], edges: GraphEdge[]): BoardLinkSuggestion[] {
  const allowed = new Set(['IP', 'DOMAIN', 'EMAIL', 'HASH', 'CRYPTO_WALLET']);
  const targets = new Map<string, GraphNode[]>();
  for (const node of nodes) {
    if (!allowed.has(node.kind)) continue;
    const value = normalizeCandidate(node.kind, node.label);
    if (!value) continue;
    const key = `${node.kind}|${value}`;
    targets.set(key, [...(targets.get(key) ?? []), node]);
  }
  const existing = new Set(edges.flatMap((edge) => [`${edge.source}|${edge.target}`, `${edge.target}|${edge.source}`]));
  const suggestions = new Map<string, BoardLinkSuggestion>();
  const observations = new Map<string, Array<{ node: GraphNode; value: string; provider: string; field: string; fetchedAt: string }>>();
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
    const raw = value.trim();
    const validIp = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(raw) && raw.split('.').every((octet) => Number(octet) <= 255);
    const validDomain = /^(?=.{4,253}\.?$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}\.?$/i.test(raw);
    const validHash = /^(?:[0-9a-f]{32}|[0-9a-f]{40}|[0-9a-f]{64})$/i.test(raw);
    const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
    if (validIp || validDomain || validHash || validEmail) {
      const kind = validIp ? 'IP' : validEmail ? 'EMAIL' : validHash ? 'HASH' : 'DOMAIN';
      const canonical = `${kind}|${normalizeCandidate(kind, raw)}`;
      const existingObservations = observations.get(canonical) ?? [];
      if (!existingObservations.some((entry) => entry.node.id === source.id && entry.provider === provider && entry.field === field)) {
        existingObservations.push({ node: source, value: raw, provider, field, fetchedAt });
        observations.set(canonical, existingObservations);
      }
    }
    for (const kind of Array.from(allowed)) {
      const normalized = normalizeCandidate(kind, value);
      for (const target of targets.get(`${kind}|${normalized}`) ?? []) {
        const pair = `${source.id}|${target.id}`;
        if (source.id === target.id || existing.has(pair)) continue;
        const key = `${pair}|${provider}|${field}|${normalized}`;
        if (!suggestions.has(key)) suggestions.set(key, { key, source: source.id, target: target.id, value: target.label, provider, field, fetchedAt });
      }
    }
  }
  for (const node of nodes) {
    for (const result of node.results ?? []) {
      if (result.status === 'OK') visit(result.data, '', node, result.provider, result.fetchedAt, 0);
    }
  }
  const directPairs = new Set(Array.from(suggestions.values()).flatMap((item) => [`${item.source}|${item.target}`, `${item.target}|${item.source}`]));
  for (const [indicator, entries] of Array.from(observations.entries())) {
    for (let i = 0; i < entries.length; i++) {
      for (const second of entries.slice(i + 1)) {
        const first = entries[i];
        if (first.node.id === second.node.id) continue;
        const ordered = [first, second].sort((a, b) => a.node.id.localeCompare(b.node.id));
        const [left, right] = ordered;
        const pair = `${left.node.id}|${right.node.id}`;
        if (existing.has(pair) || directPairs.has(pair)) continue;
        const key = `shared|${pair}|${indicator}|${left.provider}|${left.field}|${right.provider}|${right.field}`;
        if (!suggestions.has(key)) suggestions.set(key, {
          key, source: left.node.id, target: right.node.id, value: right.node.label,
          provider: left.provider, field: left.field, fetchedAt: left.fetchedAt,
          sharedValue: left.value,
          supportingSource: { provider: right.provider, field: right.field, fetchedAt: right.fetchedAt },
        });
        if (suggestions.size >= 1000) return Array.from(suggestions.values());
      }
    }
  }
  return Array.from(suggestions.values());
}

export interface RepeatedResultField {
  field: string;
  value: string;
  providers: string[];
}

/** Группируем одинаковые поля лишь для отображения, не изменяя результаты. */
export function findRepeatedResultFields(results: Array<{ provider: string; fields: Array<[string, string]> }>): RepeatedResultField[] {
  const groups = new Map<string, RepeatedResultField>();
  for (const result of results) {
    for (const [field, value] of result.fields) {
      const normalized = value.trim().toLowerCase();
      if (!field || !normalized || normalized.length > 2048) continue;
      const key = `${field.toLowerCase()}\u0000${normalized}`;
      const group = groups.get(key) ?? { field, value, providers: [] };
      if (!group.providers.includes(result.provider)) group.providers.push(result.provider);
      groups.set(key, group);
    }
  }
  return Array.from(groups.values()).filter((group) => group.providers.length > 1);
}

export interface PotentialEntityDuplicate {
  key: string;
  firstId: string;
  secondId: string;
  firstLabel: string;
  secondLabel: string;
}

/** Похожие названия организаций требуют проверки аналитиком и не объединяются автоматически. */
export function findPotentialEntityDuplicates(nodes: GraphNode[]): PotentialEntityDuplicate[] {
  const ignored = new Set(['llc', 'ltd', 'inc', 'corp', 'company', 'limited', 'incorporated', 'the', 'ooo', 'оoо']);
  const companies = nodes.filter((node) => node.kind === 'COMPANY').map((node) => ({
    node,
    tokens: Array.from(new Set(node.label.toLowerCase().match(/[a-zа-яёіїєґ0-9]+/gi) ?? [])).filter((token) => token.length >= 3 && !ignored.has(token)),
  }));
  const matches: PotentialEntityDuplicate[] = [];
  for (let i = 0; i < companies.length; i++) {
    const first = companies[i];
    if (!first.tokens.length) continue;
    for (const second of companies.slice(i + 1)) {
      if (!second.tokens.length) continue;
      const overlap = first.tokens.filter((token) => second.tokens.includes(token));
      const union = new Set([...first.tokens, ...second.tokens]).size;
      const sameDistinctiveWord = first.tokens.length === 1 && second.tokens.length === 1 && overlap[0]?.length >= 7;
      if (!sameDistinctiveWord && (overlap.length < 2 || overlap.length / union < 0.6)) continue;
      const ids = [first.node.id, second.node.id].sort();
      matches.push({ key: `duplicate|${ids[0]}|${ids[1]}|${first.node.label}|${second.node.label}`, firstId: first.node.id, secondId: second.node.id, firstLabel: first.node.label, secondLabel: second.node.label });
    }
  }
  return matches;
}
