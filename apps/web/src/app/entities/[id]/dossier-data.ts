import type { EntityKind, InvestigationGraph, ProviderResult } from '@/lib/api';

export interface DossierProfile {
  kind: 'profile' | 'mention';
  name: string;
  platform: string;
  url: string;
  description: string;
  source: string;
  observedAt: string;
}

export interface BoardConnection {
  id: string;
  direction: 'incoming' | 'outgoing';
  relation: string;
  source: string;
  targetId: string;
  targetType: 'entity' | 'note' | 'map' | 'report' | 'unknown';
  targetKind?: EntityKind;
  label: string;
  detail?: string;
}

export interface WalletAsset {
  value: string;
  source: string;
  observedAt: string;
}

export function extractWalletAssets(results: ProviderResult[]): WalletAsset[] {
  const assets: WalletAsset[] = [];
  const seen = new Set<string>();
  const ordered = results
    .filter((result) => result.status === 'OK' && result.provider === 'crypto-blockchain')
    .slice()
    .sort((a, b) => b.fetchedAt.localeCompare(a.fetchedAt));
  for (const result of ordered) {
    const data = object(result.data);
    for (const group of [data.tokens, data.eth_erc20_tokens]) {
      if (!Array.isArray(group)) continue;
      for (const value of group) {
        if (typeof value !== 'string' || !value.trim() || seen.has(value)) continue;
        seen.add(value);
        assets.push({ value, source: result.provider, observedAt: result.fetchedAt });
      }
    }
  }
  return assets;
}

export function extractBoardConnections(graph: InvestigationGraph, entityId: string): BoardConnection[] {
  const targets = new Map<
    string,
    { targetType: BoardConnection['targetType']; targetKind?: EntityKind; label: string; detail?: string }
  >();
  for (const node of graph.nodes ?? []) {
    targets.set(node.id, { targetType: 'entity', targetKind: node.kind, label: node.label });
    if (node.results?.length)
      targets.set(`res-bundle-${node.id}`, {
        targetType: 'report',
        label: node.label,
        detail: node.results.map((result) => result.provider).join(', '),
      });
    for (const result of node.results ?? [])
      targets.set(`res-${result.id}`, { targetType: 'report', label: node.label, detail: result.provider });
  }
  for (const note of graph.notes ?? [])
    targets.set(note.id, {
      targetType: 'note',
      label: note.title,
      detail: [note.body, ...(note.factItems ?? []).map((item) => `${item.label}: ${item.value}`)]
        .filter(Boolean)
        .join('\n'),
    });
  for (const map of graph.maps ?? [])
    targets.set(map.id, { targetType: 'map', label: map.label, detail: `${map.lat}, ${map.lon}` });
  const connections: BoardConnection[] = [];
  const seen = new Set<string>();
  for (const [kind, edges] of [
    ['provider', graph.edges ?? []],
    ['manual', graph.manualEdges ?? []],
  ] as const) {
    for (const edge of edges) {
      if (edge.source !== entityId && edge.target !== entityId) continue;
      if (edge.source === edge.target) continue;
      const targetId = edge.source === entityId ? edge.target : edge.source;
      const target = targets.get(targetId) ?? { targetType: 'unknown' as const, label: '' };
      const key = `${kind}:${edge.id || `${edge.source}:${edge.target}:${edge.relation}`}`;
      if (seen.has(key)) continue;
      seen.add(key);
      connections.push({
        id: key,
        direction: edge.source === entityId ? 'outgoing' : 'incoming',
        relation: typeof edge.relation === 'string' && edge.relation ? edge.relation : 'linked',
        source: edge.sourceName || kind,
        targetId,
        ...target,
      });
    }
  }
  const connected = new Set(connections.map((connection) => connection.targetId));
  for (const note of graph.notes ?? []) {
    if (note.sourceEntityId !== entityId || connected.has(note.id)) continue;
    const target = targets.get(note.id);
    if (target)
      connections.push({
        id: `note:${note.id}`,
        direction: 'outgoing',
        relation: 'note',
        source: 'board',
        targetId: note.id,
        ...target,
      });
  }
  for (const map of graph.maps ?? []) {
    if (map.sourceNodeId !== entityId || connected.has(map.id)) continue;
    const target = targets.get(map.id);
    if (target)
      connections.push({
        id: `map:${map.id}`,
        direction: 'outgoing',
        relation: 'map',
        source: 'board',
        targetId: map.id,
        ...target,
      });
  }
  return connections;
}

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function httpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

/** Возвращает возможные совпадения вместе с источником, не утверждая их принадлежность объекту. */
export function extractDossierProfiles(results: ProviderResult[]): DossierProfile[] {
  const profiles: DossierProfile[] = [];
  const seen = new Set<string>();
  const ordered = results
    .filter((result) => result.status === 'OK')
    .slice()
    .sort((a, b) => b.fetchedAt.localeCompare(a.fetchedAt));
  for (const result of ordered) {
    const data = object(result.data);
    const groups: Array<[string, unknown]> = [
      ['GitHub', data.github_profiles],
      ['ORCID', data.orcid_profiles],
      ['OpenAlex', data.openalex_authors],
      ['Wikidata', data.wikidata_entries],
      ['Wikipedia', data.wikipedia ? [data.wikipedia] : []],
      ['', data.profiles],
      ['', data.details],
      ['Web', data.web_mentions],
    ];
    for (const [fallback, entries] of groups) {
      if (!Array.isArray(entries)) continue;
      for (const entry of entries) {
        const value = object(entry);
        if (value.exists === false || value.found === false || value.status === 'not_found') continue;
        const url = httpUrl(value.url ?? (fallback === 'OpenAlex' ? value.id : undefined));
        if (!url || seen.has(url)) continue;
        seen.add(url);
        const text = (v: unknown) => (typeof v === 'string' ? v : '');
        profiles.push({
          kind: fallback === 'Web' ? 'mention' : 'profile',
          platform: text(value.platform) || fallback || new URL(url).hostname,
          name: text(value.name) || text(value.username) || text(value.title) || text(value.label) || url,
          description:
            text(value.description) ||
            text(value.bio) ||
            text(value.extract) ||
            text(value.snippet) ||
            (Array.isArray(value.institutions)
              ? value.institutions.filter((v): v is string => typeof v === 'string').join(', ')
              : ''),
          url,
          source: result.provider,
          observedAt: result.fetchedAt,
        });
      }
    }
  }
  return profiles;
}
