export type EntityKind = 'EMAIL' | 'USERNAME' | 'DOMAIN' | 'IP' | 'PHONE' | 'CRYPTO_WALLET' | 'SOCIAL_PROFILE' | 'COMPANY' | 'PERSON' | 'ASN' | 'HASH' | 'URL';
export type Severity = 'INFO' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type ProviderStatus = 'OK' | 'NOT_FOUND' | 'ERROR' | 'RATE_LIMITED' | 'DISABLED';

export interface ApiErrorShape { error: { code: string; message: string; details?: unknown[]; correlationId?: string } }
export interface Investigation {
  id: string; title: string; description?: string; status: 'OPEN' | 'IN_PROGRESS' | 'CLOSED' | 'ARCHIVED'; tags: string[];
  owner: { id: string; displayName: string }; counts: { entities: number; findings: number; evidence: number; alerts: number }; createdAt: string; updatedAt: string;
}
export interface Entity { id: string; kind: EntityKind; value: string; normalized: string; riskScore: number; lastEnrichedAt?: string }
export interface CaseEntity { id: string; investigationId: string; entity: Entity; notes?: string; tags: string[]; status: 'ACTIVE' | 'ARCHIVED' | 'EXCLUDED'; addedAt: string }
export interface Finding { id: string; entityId: string; source: string; sourceUrl?: string; type: string; severity: Severity; score: number; title: string; description: string; confidence: number; observedAt: string; fetchedAt: string }
export interface Relation { id: string; source: string; target: string; relation: string; confidence: number; sourceName: string; entity?: Entity }
export interface ProviderResult { id: string; provider: string; status: ProviderStatus; data?: unknown; error?: string; durationMs: number; fetchedAt: string }
export interface EntityDossier { entity: Entity; findings: Finding[]; results: ProviderResult[]; relations: Relation[]; notes?: string }
export interface Provider {
  name: string;
  displayName: string;
  description?: string;
  supports: EntityKind[];
  enabled: boolean;
  requiresApiKey?: boolean;
  supportsApiKey?: boolean;
  freeTier?: string;
  homepage?: string;
  status?: string;
  maskedKey?: string | null;
  keySource?: 'ui' | 'env' | null;
}
export interface Evidence { id: string; title: string; kind: 'file' | 'note' | 'link'; mimeType?: string; sizeBytes?: number; sha256?: string; createdAt: string; uploader?: { displayName: string }; analysis?: FileAnalysis }
export interface FileAnalysis { status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'UNSUPPORTED'; detectedMime?: string; sha256?: string; sha1?: string; md5?: string; metadata?: Record<string, unknown>; warnings?: string[]; analyzedAt?: string }
export interface ActivityLog { id: string; action: string; targetType?: string; targetId?: string; actor?: { displayName: string }; createdAt: string; metadata?: Record<string, unknown> }
export interface TimelineEvent { id: string; occurredAt: string; kind: string; title: string; summary?: string; actor?: { displayName: string }; source?: string; entityId?: string; evidenceId?: string; severity?: Severity; metadata?: Record<string, unknown> }
export interface AuthTokens { accessToken: string; refreshToken: string; accessTtl: number; refreshTtl: number }
export interface Paginated<T> { items: T[]; nextCursor: string | null; total: number }
export interface GraphNode {
  id: string;
  label: string;
  kind: EntityKind;
  riskScore?: number;
  notes?: string;
  results?: ProviderResult[];
  findings?: Array<{ id: string; source: string; severity: Severity; title: string; description: string; score: number }>;
}
export interface GraphEdge { id?: string; source: string; target: string; relation: string; confidence?: number; sourceName?: string }
export interface BoardNote {
  id: string;
  title: string;
  body: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  kind?: 'note' | 'ai-report' | 'analyst-pad' | 'text-block' | 'info-fact';
  category?: string;
  sourceUrl?: string;
  factItems?: Array<{
    label: string;
    value: string;
    tone?: 'neutral' | 'emerald' | 'amber' | 'rose' | 'blue' | 'violet';
    href?: string;
    hostname?: string;
    badge?: string;
  }>;
  techStack?: Array<{
    name: string;
    group: string;
    version?: string;
    website?: string;
    confidence?: number;
  }>;
  sourceEntityId?: string;
  collapsed?: boolean;
  color?: string;
}
export interface BoardMapCard { id: string; label: string; lat: number; lon: number; x: number; y: number; sourceNodeId?: string }
export interface BoardStroke { id: string; color: string; width: number; points: Array<[number, number]> }
export interface BoardCluster { id: string; name: string; color: string; cardIds: string[] }
export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  role: string;
  twoFactorEnabled: boolean;
  createdAt: string;
  lastLoginAt: string;
  stats: { boards: number; entities: number; relations: number };
}
export interface ActiveSession {
  id: string;
  ip?: string | null;
  userAgent?: string | null;
  createdAt: string;
  expiresAt: string;
}
export interface FileIntelReport {
  filename: string;
  sizeBytes: number;
  mimeType: string;
  format: 'JPEG' | 'PNG' | 'PDF' | 'OFFICE_XML' | 'UNKNOWN';
  sha256: string;
  md5: string;
  metadata: Record<string, string | number>;
  gps?: { lat: number; lng: number; altitude?: number };
  entityId: string;
}
export interface WatchlistItem {
  id: string;
  name: string;
  isActive: boolean;
  trigger: 'ENTITY_VALUE' | 'PROVIDER_FINDING' | 'RISK_SCORE';
  pattern: Record<string, unknown>;
  createdAt: string;
  _count?: { alerts: number };
}
export interface AlertItem {
  id: string;
  watchlistId?: string | null;
  investigationId?: string | null;
  title: string;
  description: string;
  severity: Severity;
  status: 'NEW' | 'ACKED' | 'RESOLVED' | 'DISMISSED';
  payload?: Record<string, unknown>;
  createdAt: string;
  ackedAt?: string | null;
  resolvedAt?: string | null;
}
export interface SearchHit {
  type: 'investigation' | 'entity' | 'finding' | 'provider_result' | 'note';
  id: string;
  title: string;
  snippet: string;
  investigationId?: string;
  entityId?: string;
  kind?: string;
  severity?: Severity;
  score?: number;
  createdAt?: string;
}
export interface SearchResponse {
  engine: 'opensearch' | 'prisma';
  total: number;
  items: SearchHit[];
}
export interface PlaybookStep {
  label: string;
  providers: string[];
  depth?: number;
}
export interface PlaybookTemplate {
  id: string;
  name: string;
  description: string;
  targetKinds: EntityKind[];
  steps: PlaybookStep[];
}
export interface PlaybookRunResult {
  playbookId: string;
  rootEntityId: string;
  queuedJobs: Array<{ entityId: string; jobId: string; step: string; providers: string[] }>;
  totalQueued: number;
}
export interface CorrelateHiddenResult {
  investigationId: string;
  discovered: number;
  links: Array<{
    fromId: string;
    toId: string;
    fromLabel: string;
    toLabel: string;
    reason: string;
    sharedValue: string;
    confidence: number;
  }>;
}
export type CryptoTraceChain =
  | 'auto'
  | 'ETH'
  | 'BNB'
  | 'POL'
  | 'ARB'
  | 'OP'
  | 'BASE'
  | 'AVAX'
  | 'BTC'
  | 'TRX'
  | 'SOL'
  | 'TON';

export interface CryptoTraceCounterparty {
  address: string;
  entityId?: string;
  chain: Exclude<CryptoTraceChain, 'auto'>;
  direction: 'out' | 'in';
  symbol: string;
  totalAmount: number;
  txCount: number;
  lastTimestamp: string;
  sampleTxHash: string;
  explorerUrl: string;
  attribution?: { label: string; category: 'exchange' | 'mixer' | 'sanctioned' | 'dex' | 'bridge' };
  hop: number;
}

export interface CryptoTraceResponse {
  sourceEntityId: string;
  sourceAddress: string;
  chain: Exclude<CryptoTraceChain, 'auto'>;
  direction: 'both' | 'out' | 'in';
  depth: number;
  nodesAdded: number;
  edgesAdded: number;
  totalTransfersScanned: number;
  stoppedAtKnown: string[];
  counterparties: CryptoTraceCounterparty[];
}

export interface AiModelOption {
  id: string;
  displayName: string;
  description: string;
  category: 'pro' | 'flash' | 'preview' | 'other';
  badge: string;
  inputTokenLimit?: number;
  outputTokenLimit?: number;
}

export interface AiModelsResponse {
  source: 'live' | 'fallback';
  fetchedAt: string;
  models: AiModelOption[];
}

export interface AiStatus {
  geminiConfigured: boolean;
  ollamaConfigured: boolean;
  defaultProvider: 'gemini' | 'ollama' | null;
  geminiModel: string;
  ollamaModel: string;
  maskedGeminiKey?: string | null;
  geminiKeySource?: 'ui' | 'env' | null;
  ollamaUrlConfigured?: string | null;
  ollamaSource?: 'ui' | 'env' | null;
}
export interface AiAgentAction {
  iteration: number;
  tool: string;
  arguments: Record<string, unknown>;
  summary: string;
  ok: boolean;
}
export interface AiAnalysisResult {
  provider: 'gemini' | 'ollama';
  model: string;
  language: 'ru' | 'uk' | 'en';
  generatedAt: string;
  summary: string;
  hypotheses: Array<{ title: string; confidence: string | number; reasoning: string }>;
  contradictions: string[];
  nextSteps: string[];
  reportMarkdown: string;
  actions?: AiAgentAction[];
  boardMutated?: boolean;
  interactionId?: string | null;
  viaPythonAgent?: boolean;
}
export interface BoardSavedSnapshot {
  id: string;
  name: string;
  createdAt: string;
  nodeCount: number;
  edgeCount: number;
  state: {
    positions: Record<string, { x: number; y: number }>;
    notes: BoardNote[];
    maps: BoardMapCard[];
    manualEdges: GraphEdge[];
    hiddenIds: string[];
    cardColors: Record<string, string>;
    cardConfidence: Record<string, number>;
    clusters: BoardCluster[];
    strokes: BoardStroke[];
  };
}
export interface InvestigationGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  positions?: Record<string, { x: number; y: number }>;
  notes?: BoardNote[];
  maps?: BoardMapCard[];
  manualEdges?: GraphEdge[];
  hiddenIds?: string[];
  cardColors?: Record<string, string>;
  cardConfidence?: Record<string, number>;
  clusters?: BoardCluster[];
  strokes?: BoardStroke[];
  snapshots?: BoardSavedSnapshot[];
  aiCreatedIds?: string[];
  zoom?: number;
  pan?: { x: number; y: number };
}

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? '/api/v1';

function token() { return typeof window === 'undefined' ? null : localStorage.getItem('osint.access-token'); }
function isJwtExpiringSoon(jwt: string, skewSec = 60): boolean {
  try {
    const parts = jwt.split('.');
    if (parts.length !== 3) return false;
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: number };
    return typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now() + skewSec * 1000;
  } catch {
    return false;
  }
}
let refreshInFlight: Promise<string | null> | null = null;

const DEMO_CASES_KEY = 'fieldwork.demo.cases';
function demoCases(): Record<string, unknown>[] {
  if (typeof window === 'undefined') return [];
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(DEMO_CASES_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object' && typeof entry.id === 'string' && typeof entry.title === 'string') : [];
  } catch { return []; }
}

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public correlationId?: string) { super(message); }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  return requestOnce<T>(path, init, true);
}

async function requestOnce<T>(path: string, init: RequestInit, canRefresh: boolean): Promise<T> {
  if (process.env.NEXT_PUBLIC_DEMO_MODE === '1') {
    const route = path.split('?')[0];
    const demoCase = { id: 'demo-case', title: 'Public website review', description: 'Example case for reviewing the workspace layout.', status: 'IN_PROGRESS', tags: ['demo'], owner: { id: 'demo', displayName: 'Demo workspace' }, counts: { entities: 0, findings: 0, evidence: 0, alerts: 0 }, entities: [], createdAt: '2026-01-10T10:00:00Z', updatedAt: '2026-01-10T10:00:00Z' };
    const cases = [...demoCases(), demoCase];
    if (route === '/investigations' && init.method === 'POST') {
      const body = JSON.parse(String(init.body ?? '{}')) as { title?: string; description?: string; tags?: string[] };
      if (!body.title?.trim()) throw new ApiError(400, 'INVALID_TITLE', 'Enter a case title.');
      const now = new Date().toISOString();
      const created = { ...demoCase, id: crypto.randomUUID(), title: body.title.trim(), description: body.description?.trim(), tags: body.tags ?? [], status: 'OPEN', createdAt: now, updatedAt: now };
      localStorage.setItem(DEMO_CASES_KEY, JSON.stringify([created, ...demoCases()]));
      return created as T;
    }
    if (init.method && init.method !== 'GET') throw new ApiError(403, 'DEMO_READ_ONLY', 'This action is unavailable in the local demo.');
    if (route === '/investigations') return cases as T;
    const caseMatch = route.match(/^\/investigations\/([^/]+)(?:\/(evidence|timeline|graph))?$/);
    if (caseMatch) {
      const current = cases.find(entry => entry.id === caseMatch[1]);
      if (!current) throw new ApiError(404, 'DEMO_NOT_FOUND', 'Case not found.');
      if (caseMatch[2] === 'graph') return { nodes: [], edges: [] } as T;
      if (caseMatch[2]) return { items: [], nextCursor: null, total: 0 } as T;
      return current as T;
    }
    if (route === '/entities' || route === '/providers') return [] as T;
    if (route === '/activity' || route === '/investigations/demo-case/evidence' || route === '/investigations/demo-case/timeline') return { items: [], nextCursor: null, total: 0 } as T;
    if (route === '/investigations/demo-case/graph') return { nodes: [], edges: [] } as T;
    throw new ApiError(404, 'DEMO_NOT_FOUND', 'This record is unavailable in the local demo.');
  }
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  let accessToken = token();
  if (accessToken && canRefresh && !path.startsWith('/auth/') && isJwtExpiringSoon(accessToken)) {
    const refreshed = await refreshAccessToken();
    if (refreshed) accessToken = refreshed;
  }
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  const response = await fetch(`${BASE_URL}${path}`, { ...init, headers });
  if (response.status === 401 && canRefresh && !path.startsWith('/auth/')) {
    const refreshed = await refreshAccessToken();
    if (refreshed) return requestOnce<T>(path, init, false);
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as ApiErrorShape | null;
    const rawMsg = payload?.error?.message;
    const localized =
      rawMsg === 'Invalid credentials'
        ? 'Неверный email или пароль'
        : rawMsg === 'Unauthorized'
          ? 'Требуется авторизация'
          : rawMsg === 'Forbidden'
            ? 'Недостаточно прав для этого действия'
            : response.status === 429 && !rawMsg
              ? 'Слишком много запросов. Повторите через несколько секунд.'
              : rawMsg ?? 'Ошибка запроса. Попробуйте ещё раз.';
    throw new ApiError(response.status, payload?.error?.code ?? `HTTP_${response.status}`, localized, payload?.error?.correlationId);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export async function refreshAccessToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const refreshToken = localStorage.getItem('osint.refresh-token');
      if (!refreshToken) return null;
      const response = await fetch(`${BASE_URL}/auth/refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ refreshToken }) });
      if (!response.ok) { localStorage.removeItem('osint.access-token'); localStorage.removeItem('osint.refresh-token'); window.dispatchEvent(new Event('osint:session-ended')); return null; }
      const payload = await response.json() as AuthTokens;
      localStorage.setItem('osint.access-token', payload.accessToken);
      localStorage.setItem('osint.refresh-token', payload.refreshToken);
      return payload.accessToken;
    })().finally(() => { refreshInFlight = null; });
  }
  return refreshInFlight;
}

// The deployed P0 API returns Prisma-shaped envelopes; this adapter normalizes them until P1 DTOs land.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = Record<string, any>;
const page = <T>(items: T[]): Paginated<T> => ({ items, nextCursor: null, total: items.length });
function mapPage<T>(raw: Raw[] | Paginated<Raw>, map: (item: Raw) => T): Paginated<T> {
  return Array.isArray(raw) ? page(raw.map(map)) : { ...raw, items: raw.items.map(map) };
}
function entity(raw: Raw): Entity { return { id: raw.id, kind: raw.kind, value: raw.value, normalized: raw.normalized ?? raw.value.toLowerCase(), riskScore: raw.findings?.reduce?.((sum: number, finding: Raw) => sum + (finding.score ?? 0), 0) ?? 0, lastEnrichedAt: raw.results?.[0]?.fetchedAt }; }
function investigation(raw: Raw): Investigation { return { id: raw.id, title: raw.title, description: raw.description ?? undefined, status: raw.status, tags: raw.tags ?? [], owner: raw.owner ?? { id: raw.ownerId, displayName: 'Investigation owner' }, counts: raw.counts ?? { entities: raw._count?.entities ?? raw.entities?.length ?? 0, findings: raw._count?.findings ?? 0, evidence: raw._count?.evidence ?? raw.evidence?.length ?? 0, alerts: raw._count?.alerts ?? raw.alerts?.length ?? 0 }, createdAt: raw.createdAt, updatedAt: raw.updatedAt }; }
function dossier(raw: Raw): EntityDossier { const source = entity(raw); return { entity: source, notes: raw.notes ?? undefined, findings: (raw.findings ?? []).map((finding: Raw) => ({ ...finding, entityId: finding.entityId ?? source.id, confidence: finding.confidence ?? 1, observedAt: finding.observedAt ?? finding.createdAt, fetchedAt: finding.fetchedAt ?? finding.createdAt })), results: raw.results ?? [], relations: [...(raw.outRelations ?? []).map((relation: Raw) => ({ id: relation.id, source: relation.fromId, target: relation.toId, relation: relation.relation, confidence: relation.confidence, sourceName: relation.source, entity: relation.to ? entity(relation.to) : undefined })), ...(raw.inRelations ?? []).map((relation: Raw) => ({ id: relation.id, source: relation.fromId, target: relation.toId, relation: relation.relation, confidence: relation.confidence, sourceName: relation.source, entity: relation.from ? entity(relation.from) : undefined }))] }; }

export interface WalletMonitor {
  id: string; entityId: string; chain: string; historyProvider: string; active: boolean; status: string;
  error: string | null; backfillDone: boolean; lastCheckedAt: string | null;
}
export interface WalletTransferRecord {
  id: string; source: string; occurredAt: string; data: Record<string, unknown>;
}
export interface WalletHistoricalPrice {
  coin: string; usd: number; timestamp: number; symbol: string | null; confidence: number | null; source: string;
}
export interface BitcoinUtxo {
  txid: string; vout: number; value: number; status: { confirmed: boolean; block_height?: number };
}

export const api = {
  walletMonitors: (investigationId: string, entityId: string) => request<WalletMonitor[]>(`/investigations/${investigationId}/wallet-monitors?entityId=${encodeURIComponent(entityId)}`),
  startWalletMonitor: (investigationId: string, entityId: string, chain: string) => request<WalletMonitor>(`/investigations/${investigationId}/wallet-monitors`, { method: 'POST', body: JSON.stringify({ entityId, chain }) }),
  stopWalletMonitor: (investigationId: string, monitorId: string) => request<WalletMonitor>(`/investigations/${investigationId}/wallet-monitors/${monitorId}`, { method: 'DELETE' }),
  rescanWalletMonitor: (investigationId: string, monitorId: string) => request<WalletMonitor>(`/investigations/${investigationId}/wallet-monitors/${monitorId}/rescan`, { method: 'POST' }),
  walletHistory: (investigationId: string, monitorId: string, cursor?: string) => request<{ items: WalletTransferRecord[]; total: number; nextCursor: string | null }>(`/investigations/${investigationId}/wallet-monitors/${monitorId}/transfers${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`),
  addWalletTransactionToGraph: (investigationId: string, monitorId: string, transferId: string) => request<{ transactionEntityId: string; participants: number; edges: number; omitted: number }>(`/investigations/${investigationId}/wallet-monitors/${monitorId}/transfers/${transferId}/graph`, { method: 'POST' }),
  walletHistoricalPrice: (investigationId: string, monitorId: string, transferId: string) => request<{ price: WalletHistoricalPrice | null }>(`/investigations/${investigationId}/wallet-monitors/${monitorId}/transfers/${transferId}/price`),
  walletUtxos: (investigationId: string, monitorId: string) => request<{ items: BitcoinUtxo[]; source: string; observedAt: string }>(`/investigations/${investigationId}/wallet-monitors/${monitorId}/utxos`),
  login: (body: { email: string; password: string; totpCode?: string }) => request<AuthTokens>('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  register: (body: { email: string; password: string; displayName: string }) => request<{ message: string }>('/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  logout: (refreshToken: string) => request<void>('/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken }) }),
  me: () => request<UserProfile>('/auth/me'),
  updateProfile: (body: { displayName: string; currentPassword?: string }) =>
    request<{ id: string; displayName: string; email: string }>('/auth/profile', { method: 'PATCH', body: JSON.stringify(body) }),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    request<{ message: string }>('/auth/change-password', { method: 'POST', body: JSON.stringify(body) }),
  generateSeedPhrase: () =>
    request<{ phrase: string[]; generatedAt: string }>('/auth/seed-phrase', { method: 'POST' }),
  sessions: () => request<{ items: ActiveSession[]; total: number }>('/auth/sessions'),
  revokeOtherSessions: (currentRefreshToken?: string) =>
    request<{ revokedCount: number }>('/auth/sessions/revoke-others', { method: 'POST', body: JSON.stringify({ currentRefreshToken }) }),
  investigations: async (params = '') => mapPage(await request<Raw[] | Paginated<Raw>>(`/investigations${params}`), investigation),
  investigation: async (id: string) => investigation(await request<Raw>(`/investigations/${id}`)),
  createInvestigation: async (body: { title: string; description?: string; tags?: string[] }) => investigation(await request<Raw>('/investigations', { method: 'POST', body: JSON.stringify(body) })),
  updateInvestigation: async (id: string, body: { title?: string; description?: string; tags?: string[]; status?: string }) => investigation(await request<Raw>(`/investigations/${id}`, { method: 'PATCH', body: JSON.stringify(body) })),
  deleteInvestigation: (id: string) => request<{ deleted: boolean; id: string }>(`/investigations/${id}`, { method: 'DELETE' }),
  caseEntities: async (id: string, params = ''): Promise<Paginated<CaseEntity>> => mapPage(await request<Raw[] | Paginated<Raw>>(`/investigations/${id}/entities${params}`), (raw: Raw): CaseEntity => ({ id: raw.id, investigationId: id, entity: entity(raw.entity ?? raw), notes: raw.notes ?? undefined, tags: raw.tags ?? [], status: raw.status ?? 'ACTIVE', addedAt: raw.addedAt ?? raw.createdAt })),
  addEntity: async (id: string, body: { kind: EntityKind; value: string; notes?: string }) => { const raw = await request<Raw>(`/investigations/${id}/entities`, { method: 'POST', body: JSON.stringify(body) }); return { id: raw.id, investigationId: id, entity: entity(raw.entity ?? raw), notes: raw.notes ?? undefined, tags: raw.tags ?? [], status: (raw.status ?? 'ACTIVE') as 'ACTIVE', addedAt: raw.addedAt ?? raw.createdAt }; },
  detachEntity: (investigationId: string, entityId: string) => request<{ detached: boolean }>(`/investigations/${investigationId}/entities/${entityId}`, { method: 'DELETE' }),
  entity: async (id: string) => dossier(await request<Raw>(`/entities/${id}`)),
  entities: async (params = '') => mapPage(await request<Raw[] | Paginated<Raw>>(`/entities${params}`), entity),
  deleteEntity: (id: string) => request<{ deleted: boolean; id: string }>(`/entities/${id}`, { method: 'DELETE' }),
  purgeOrphanEntities: () => request<{ deleted: number }>('/entities/orphans', { method: 'DELETE' }),
  updateEntity: (
    id: string,
    body: { value?: string; kind?: string; notes?: string | null; investigationId?: string },
  ) =>
    request<Entity>(`/entities/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  enrich: (id: string, providers?: string[], forceRefresh?: boolean) =>
    request<{ jobId: string }>(`/entities/${id}/enrichments`, {
      method: 'POST',
      body: JSON.stringify({
        ...(providers?.length ? { providers } : {}),
        ...(forceRefresh ? { forceRefresh: true } : {}),
      }),
    }),
  enrichmentStatus: (jobId: string) => request<{ id: string; state: string; progress?: number; failedReason?: string; result?: { totalProviders?: number; successCount?: number; errorCount?: number } | null }>(`/enrichments/${jobId}`),
  graph: (id: string) => request<InvestigationGraph>(`/investigations/${id}/graph`),
  saveGraph: (id: string, data: Record<string, unknown>) => request<unknown>(`/investigations/${id}/graph`, { method: 'POST', body: JSON.stringify(data) }),
  cleanupBoard: (
    id: string,
    opts: {
      dryRun?: boolean;
      deduplicateResults?: boolean;
      removeFailedResults?: boolean;
      pruneGraphGhosts?: boolean;
      pruneOrphans?: boolean;
    } = {},
  ) =>
    request<{
      ok: boolean;
      dryRun: boolean;
      deduplicatedResults: number;
      removedFailedResults: number;
      prunedGraphKeys: number;
      prunedManualEdges: number;
      prunedOrphanedEntities: number;
      orphanSamples?: Array<{ kind: string; value: string }>;
    }>(`/investigations/${id}/cleanup`, { method: 'POST', body: JSON.stringify(opts) }),
  timeline: (id: string) => request<Paginated<TimelineEvent>>(`/investigations/${id}/timeline`),
  correlations: (id: string) => request<{ correlations: Record<string, Array<{ id: string; title: string }>> }>(`/investigations/${id}/correlations`),
  correlateHidden: (id: string) => request<CorrelateHiddenResult>(`/investigations/${id}/correlate-hidden`, { method: 'POST' }),
  runPivotPlaybook: (investigationId: string, entityId: string) =>
    request<{ rootEntityId: string; queuedCount: number; entityIds: string[]; jobs: Array<{ entityId: string; jobId: string }>; failedEntityIds: string[]; skippedCount: number }>(`/investigations/${investigationId}/pivot/${entityId}`, { method: 'POST' }),
  playbooks: () => request<PlaybookTemplate[]>('/playbooks'),
  runPlaybook: (
    investigationId: string,
    body: { entityId: string; playbookId?: string; customSteps?: PlaybookStep[]; forceRefresh?: boolean },
  ) => request<PlaybookRunResult>(`/playbooks/investigations/${investigationId}/run`, { method: 'POST', body: JSON.stringify(body) }),
  watchlists: () => request<WatchlistItem[]>('/watchlists'),
  createWatchlist: (body: { name: string; trigger: WatchlistItem['trigger']; pattern: Record<string, unknown>; isActive?: boolean }) =>
    request<WatchlistItem>('/watchlists', { method: 'POST', body: JSON.stringify(body) }),
  updateWatchlist: (id: string, body: Partial<{ name: string; isActive: boolean; pattern: Record<string, unknown> }>) =>
    request<WatchlistItem>(`/watchlists/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteWatchlist: (id: string) => request<{ deleted: boolean; id: string }>(`/watchlists/${id}`, { method: 'DELETE' }),
  alerts: (params = '') => request<Paginated<AlertItem>>(`/alerts${params}`),
  updateAlertStatus: (id: string, status: AlertItem['status']) =>
    request<AlertItem>(`/alerts/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  search: (q: string, type?: string) =>
    request<SearchResponse>(`/search?q=${encodeURIComponent(q)}${type ? `&type=${encodeURIComponent(type)}` : ''}`),
  reindexSearch: () => request<{ indexed: number; engine: string }>('/search/reindex', { method: 'POST' }),
  aiStatus: () => request<AiStatus>('/ai/status'),
  traceCryptoWallet: (
    investigationId: string,
    body: {
      entityId: string;
      chain?: CryptoTraceChain;
      direction?: 'both' | 'out' | 'in';
      depth?: number;
      limit?: number;
      minAmount?: number;
      stopOnKnownExchanges?: boolean;
    },
  ) =>
    request<CryptoTraceResponse>(`/investigations/${investigationId}/crypto/trace`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  aiModels: () => request<AiModelsResponse>('/ai/models'),
  probeAiModels: (geminiApiKey: string) =>
    request<AiModelsResponse>('/ai/models/probe', { method: 'POST', body: JSON.stringify({ geminiApiKey }) }),
  setAiConfig: (body: { geminiApiKey?: string; geminiModel?: string; ollamaUrl?: string; ollamaModel?: string }) =>
    request<AiStatus>('/ai/config', { method: 'PUT', body: JSON.stringify(body) }),
  clearAiConfig: () => request<AiStatus>('/ai/config', { method: 'DELETE' }),
  analyzeInvestigation: (
    investigationId: string,
    body: { provider?: 'gemini' | 'ollama'; language?: 'ru' | 'uk' | 'en'; model?: string } = {},
    signal?: AbortSignal,
  ) => request<AiAnalysisResult>(`/ai/investigations/${investigationId}/analyze`, { method: 'POST', body: JSON.stringify(body), signal }),
  runAiAgent: (
    investigationId: string,
    body: {
      prompt: string;
      provider?: 'gemini' | 'ollama';
      language?: 'ru' | 'uk' | 'en';
      model?: string;
      maxIterations?: number;
      previousInteractionId?: string;
    },
    signal?: AbortSignal,
  ) => request<AiAnalysisResult>(`/ai/investigations/${investigationId}/agent`, { method: 'POST', body: JSON.stringify(body), signal }),
  getAiChatHistory: (investigationId: string) =>
    request<{
      messages: Array<{
        id: string;
        role: 'user' | 'assistant';
        text: string;
        pinned?: Array<Record<string, unknown>>;
        result?: AiAnalysisResult;
        createdAt: string;
        error?: string;
      }>;
      interactionId: string | null;
      updatedAt: string | null;
    }>(`/ai/investigations/${investigationId}/chat`),
  saveAiChatHistory: (
    investigationId: string,
    body: {
      messages: Array<{
        id: string;
        role: 'user' | 'assistant';
        text: string;
        pinned?: Array<Record<string, unknown>>;
        result?: AiAnalysisResult;
        createdAt: string;
        error?: string;
      }>;
      interactionId?: string | null;
    },
  ) =>
    request<{ messages: unknown[]; interactionId: string | null; updatedAt: string | null }>(
      `/ai/investigations/${investigationId}/chat`,
      { method: 'PUT', body: JSON.stringify(body) },
    ),
  clearAiChatHistory: (investigationId: string) =>
    request<{ cleared: boolean }>(`/ai/investigations/${investigationId}/chat`, { method: 'DELETE' }),
  providers: () => request<Provider[]>('/providers'),
  setProviderKey: (name: string, apiKey: string) =>
    request<{ name: string; enabled: boolean; maskedKey: string | null; source: 'ui' | 'env' | null }>(
      `/providers/${encodeURIComponent(name)}/key`,
      { method: 'PUT', body: JSON.stringify({ apiKey }) },
    ),
  deleteProviderKey: (name: string) =>
    request<{ name: string; enabled: boolean; maskedKey: string | null; source: 'ui' | 'env' | null }>(
      `/providers/${encodeURIComponent(name)}/key`,
      { method: 'DELETE' },
    ),
  evidence: (investigationId: string) => request<Paginated<Evidence>>(`/investigations/${investigationId}/evidence`),
  uploadEvidence: (investigationId: string, file: File) => { const form = new FormData(); form.append('file', file); return request<Evidence>(`/investigations/${investigationId}/evidence/files`, { method: 'POST', body: form }); },
  analyzeFileMetadata: (investigationId: string, file: File) => { const form = new FormData(); form.append('file', file); return request<FileIntelReport>(`/investigations/${investigationId}/file-intel`, { method: 'POST', body: form }); },
  activity: (params = '') => request<Paginated<ActivityLog>>(`/activity${params}`),
  computedGraph: (id: string, params = '') => request<InvestigationGraph>(`/investigations/${id}/graph/computed${params}`),
};

export function detectEntityKind(value: string): EntityKind | null {
  const v = value.trim();
  if (/^https?:\/\//i.test(v)) return 'URL';
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(v) || (/^[0-9a-f:]+$/i.test(v) && v.includes(':'))) return 'IP';
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return 'EMAIL';
  if (/^(?:[a-f\d]{32}|[a-f\d]{40}|[a-f\d]{64})$/i.test(v)) return 'HASH';
  if (
    /^(?:bc1[a-z0-9]{25,62}|0x[a-fA-F0-9]{40}|[13][a-km-zA-HJ-NP-Z1-9]{25,34}|T[1-9A-HJ-NP-Za-km-z]{33}|ltc1[a-z0-9]{25,62}|[LM][a-km-zA-HJ-NP-Z1-9]{26,33}|D[5-9A-HJ-NP-U][1-9A-HJ-NP-Za-km-z]{32}|(?:EQ|UQ)[A-Za-z0-9_-]{46})$/.test(v) ||
    (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v) && /[0-9]/.test(v) && /[a-z]/.test(v) && /[A-Z]/.test(v))
  ) {
    return 'CRYPTO_WALLET';
  }
  if (/^\+?[\d\s().-]{7,24}$/.test(v)) return 'PHONE';
  if (/^AS\d{1,10}$/i.test(v)) return 'ASN';
  if (/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i.test(v)) return 'DOMAIN';
  if (/^[\w.-]{2,64}$/.test(v)) return 'USERNAME';
  return null;
}
