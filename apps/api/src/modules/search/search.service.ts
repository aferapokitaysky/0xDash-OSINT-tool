import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { AccessControlService } from '../../common/access-control.service';
import { SessionUser } from '@osint/types';

export type SearchDocType =
  | 'investigation'
  | 'entity'
  | 'finding'
  | 'provider_result'
  | 'note';

export interface SearchDocument {
  type: SearchDocType;
  id: string;
  ownerId: string | null;
  investigationId: string | null;
  entityId: string | null;
  title: string;
  content: string;
  kind: string | null;
  severity: string | null;
  createdAt: string;
}

export interface SearchHit {
  type: SearchDocType;
  id: string;
  investigationId: string | null;
  entityId: string | null;
  title: string;
  snippet: string;
  kind: string | null;
  severity: string | null;
  score: number;
  createdAt: string;
}

export interface SearchResponse {
  engine: 'opensearch' | 'prisma';
  total: number;
  items: SearchHit[];
}

export interface ReindexResult {
  indexed: number;
  engine: 'opensearch' | 'prisma';
}

const INDEX_NAME = 'oxdash-intel';
const MAX_PROVIDER_DATA_BYTES = 32 * 1024;
const OPENSEARCH_TIMEOUT_MS = 3500;
const VALID_SEARCH_TYPES = new Set<string>([
  'investigation',
  'entity',
  'finding',
  'provider_result',
  'note',
]);

function truncateString(input: string, maxLen: number): string {
  return input.length > maxLen ? input.slice(0, maxLen) : input;
}

function safeJsonStringify(data: unknown, maxLen = MAX_PROVIDER_DATA_BYTES): string {
  if (data === null || data === undefined) return '';
  try {
    return truncateString(JSON.stringify(data), maxLen);
  } catch {
    return '';
  }
}

function extractGraphNotes(
  graphData: unknown,
): Array<{ id: string; title: string; content: string }> {
  if (!graphData || typeof graphData !== 'object') return [];
  const rawNotes = (graphData as Record<string, unknown>).notes;
  if (!Array.isArray(rawNotes)) return [];

  const extracted: Array<{ id: string; title: string; content: string }> = [];
  rawNotes.forEach((item, idx) => {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed) {
        extracted.push({
          id: `note-${idx}`,
          title: trimmed.slice(0, 80),
          content: trimmed,
        });
      }
      return;
    }
    if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const text = [rec.text, rec.content, rec.body]
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .join(' ')
        .trim();
      const title =
        (typeof rec.title === 'string' && rec.title.trim()) ||
        (text ? text.slice(0, 80) : '');
      if (title || text) {
        extracted.push({
          id: typeof rec.id === 'string' && rec.id ? rec.id : `note-${idx}`,
          title: title || 'Graph Note',
          content: text || title,
        });
      }
    }
  });
  return extracted;
}

function buildSnippet(content: string, query: string, maxLen = 220): string {
  if (!content) return '';
  const lower = content.toLowerCase();
  const qLower = query.toLowerCase().trim();
  const idx = qLower ? lower.indexOf(qLower) : -1;
  if (idx === -1) {
    return content.length > maxLen ? `${content.slice(0, maxLen)}…` : content;
  }
  const start = Math.max(0, idx - 70);
  const end = Math.min(content.length, idx + qLower.length + 120);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < content.length ? '…' : '';
  return `${prefix}${content.slice(start, end)}${suffix}`;
}

@Injectable()
export class SearchService implements OnModuleInit {
  private readonly logger = new Logger(SearchService.name);
  private readonly opensearchUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly accessControl: AccessControlService,
    private readonly configService: ConfigService,
  ) {
    const configured =
      this.configService.get<string>('OPENSEARCH_URL') || 'http://opensearch:9200';
    this.opensearchUrl = configured.replace(/\/+$/, '');
  }

  onModuleInit() {
    void this.ensureIndex().catch((err: Error) => {
      this.logger.warn(
        `OpenSearch index init skipped (fallback to Prisma active): ${err.message}`,
      );
    });
  }

  async ensureIndex(): Promise<boolean> {
    try {
      const headRes = await fetch(`${this.opensearchUrl}/${INDEX_NAME}`, {
        method: 'HEAD',
        signal: AbortSignal.timeout(OPENSEARCH_TIMEOUT_MS),
      });
      if (headRes.ok) {
        return true;
      }

      const createRes = await fetch(`${this.opensearchUrl}/${INDEX_NAME}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mappings: {
            properties: {
              type: { type: 'keyword' },
              id: { type: 'keyword' },
              ownerId: { type: 'keyword' },
              investigationId: { type: 'keyword' },
              entityId: { type: 'keyword' },
              title: { type: 'text' },
              content: { type: 'text' },
              kind: { type: 'keyword' },
              severity: { type: 'keyword' },
              createdAt: { type: 'date' },
            },
          },
        }),
        signal: AbortSignal.timeout(OPENSEARCH_TIMEOUT_MS),
      });

      if (!createRes.ok && createRes.status !== 400) {
        this.logger.warn(`Failed to create OpenSearch index: HTTP ${createRes.status}`);
        return false;
      }
      return true;
    } catch (err) {
      this.logger.warn(`OpenSearch unreachable during ensureIndex: ${(err as Error).message}`);
      return false;
    }
  }

  async indexInvestigation(id: string): Promise<void> {
    try {
      const inv = await this.prisma.investigation.findUnique({
        where: { id },
        include: { graphState: true },
      });
      if (!inv) return;

      const docs: Array<{ docId: string; doc: SearchDocument }> = [
        {
          docId: `investigation:${inv.id}`,
          doc: {
            type: 'investigation',
            id: inv.id,
            ownerId: inv.ownerId,
            investigationId: inv.id,
            entityId: null,
            title: inv.title,
            content: [inv.description ?? '', ...(inv.tags ?? [])].filter(Boolean).join(' '),
            kind: inv.status,
            severity: null,
            createdAt: inv.createdAt.toISOString(),
          },
        },
      ];

      const notes = extractGraphNotes(inv.graphState?.data);
      for (const note of notes) {
        docs.push({
          docId: `note:${inv.id}:${note.id}`,
          doc: {
            type: 'note',
            id: `${inv.id}:${note.id}`,
            ownerId: inv.ownerId,
            investigationId: inv.id,
            entityId: null,
            title: note.title,
            content: note.content,
            kind: 'NOTE',
            severity: null,
            createdAt: (inv.graphState?.updatedAt ?? inv.updatedAt).toISOString(),
          },
        });
      }

      await this.bulkIndex(docs);
    } catch (err) {
      this.logger.warn(`indexInvestigation(${id}) failed: ${(err as Error).message}`);
    }
  }

  async indexEntity(entityId: string): Promise<void> {
    try {
      const entity = await this.prisma.entity.findUnique({
        where: { id: entityId },
        include: {
          findings: true,
          results: {
            orderBy: { fetchedAt: 'desc' },
            take: 50,
          },
          investigations: {
            select: { investigationId: true },
            take: 1,
          },
        },
      });
      if (!entity) return;

      const primaryInvestigationId = entity.investigations[0]?.investigationId ?? null;
      const docs: Array<{ docId: string; doc: SearchDocument }> = [];

      const findingsText = entity.findings
        .map((f) => `${f.source} ${f.type} ${f.title} ${f.description}`)
        .join(' ');
      const providerDataCombined = truncateString(
        entity.results
          .map((r) => `${r.provider} ${safeJsonStringify(r.data, MAX_PROVIDER_DATA_BYTES)}`)
          .join(' '),
        MAX_PROVIDER_DATA_BYTES,
      );

      docs.push({
        docId: `entity:${entity.id}`,
        doc: {
          type: 'entity',
          id: entity.id,
          ownerId: entity.createdById,
          investigationId: primaryInvestigationId,
          entityId: entity.id,
          title: entity.value,
          content: [entity.value, entity.kind, findingsText, providerDataCombined]
            .filter(Boolean)
            .join(' '),
          kind: entity.kind,
          severity: null,
          createdAt: entity.createdAt.toISOString(),
        },
      });

      for (const f of entity.findings) {
        docs.push({
          docId: `finding:${f.id}`,
          doc: {
            type: 'finding',
            id: f.id,
            ownerId: entity.createdById,
            investigationId: primaryInvestigationId,
            entityId: entity.id,
            title: f.title,
            content: `${f.source} ${f.type} ${entity.value} ${f.description}`,
            kind: f.type,
            severity: f.severity,
            createdAt: f.createdAt.toISOString(),
          },
        });
      }

      for (const r of entity.results) {
        const serialized = safeJsonStringify(r.data, MAX_PROVIDER_DATA_BYTES);
        docs.push({
          docId: `provider_result:${r.id}`,
          doc: {
            type: 'provider_result',
            id: r.id,
            ownerId: entity.createdById,
            investigationId: primaryInvestigationId,
            entityId: entity.id,
            title: `${r.provider} — ${entity.value}`,
            content: `${r.provider} ${entity.value} ${serialized}`.trim(),
            kind: r.provider,
            severity: null,
            createdAt: r.fetchedAt.toISOString(),
          },
        });
      }

      await this.bulkIndex(docs);
    } catch (err) {
      this.logger.warn(`indexEntity(${entityId}) failed: ${(err as Error).message}`);
    }
  }

  async deleteInvestigation(investigationId: string): Promise<void> {
    if (!this.opensearchUrl || !investigationId) return;
    try {
      await fetch(`${this.opensearchUrl}/${INDEX_NAME}/_delete_by_query?refresh=true`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: {
            bool: {
              should: [
                { term: { investigationId } },
                { term: { id: investigationId } },
              ],
              minimum_should_match: 1,
            },
          },
        }),
        signal: AbortSignal.timeout(OPENSEARCH_TIMEOUT_MS),
      });
    } catch (err) {
      this.logger.warn(`deleteInvestigation(${investigationId}) failed: ${(err as Error).message}`);
    }
  }

  async deleteEntities(entityIds: string[]): Promise<void> {
    if (!this.opensearchUrl || entityIds.length === 0) return;
    try {
      await fetch(`${this.opensearchUrl}/${INDEX_NAME}/_delete_by_query?refresh=true`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: {
            terms: { entityId: entityIds.slice(0, 1000) },
          },
        }),
        signal: AbortSignal.timeout(OPENSEARCH_TIMEOUT_MS),
      });
    } catch (err) {
      this.logger.warn(`deleteEntities failed: ${(err as Error).message}`);
    }
  }

  async reindexAll(): Promise<ReindexResult> {
    const ready = await this.ensureIndex();
    if (!ready) {
      return { indexed: 0, engine: 'prisma' };
    }

    // Clear stale deleted documents before full reindex
    try {
      await fetch(`${this.opensearchUrl}/${INDEX_NAME}/_delete_by_query?refresh=true`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: { match_all: {} } }),
        signal: AbortSignal.timeout(OPENSEARCH_TIMEOUT_MS),
      });
    } catch {
      // ignore if index is empty
    }

    const docs: Array<{ docId: string; doc: SearchDocument }> = [];

    const [investigations, entities, findings, providerResults] = await Promise.all([
      this.prisma.investigation.findMany({
        include: { graphState: true },
      }),
      this.prisma.entity.findMany({
        include: {
          investigations: { select: { investigationId: true }, take: 1 },
        },
      }),
      this.prisma.finding.findMany({
        include: {
          entity: {
            select: {
              id: true,
              value: true,
              createdById: true,
              investigations: { select: { investigationId: true }, take: 1 },
            },
          },
        },
      }),
      this.prisma.providerResult.findMany({
        include: {
          entity: {
            select: {
              id: true,
              value: true,
              createdById: true,
              investigations: { select: { investigationId: true }, take: 1 },
            },
          },
        },
      }),
    ]);

    for (const inv of investigations) {
      docs.push({
        docId: `investigation:${inv.id}`,
        doc: {
          type: 'investigation',
          id: inv.id,
          ownerId: inv.ownerId,
          investigationId: inv.id,
          entityId: null,
          title: inv.title,
          content: [inv.description ?? '', ...(inv.tags ?? [])].filter(Boolean).join(' '),
          kind: inv.status,
          severity: null,
          createdAt: inv.createdAt.toISOString(),
        },
      });

      const notes = extractGraphNotes(inv.graphState?.data);
      for (const note of notes) {
        docs.push({
          docId: `note:${inv.id}:${note.id}`,
          doc: {
            type: 'note',
            id: `${inv.id}:${note.id}`,
            ownerId: inv.ownerId,
            investigationId: inv.id,
            entityId: null,
            title: note.title,
            content: note.content,
            kind: 'NOTE',
            severity: null,
            createdAt: (inv.graphState?.updatedAt ?? inv.updatedAt).toISOString(),
          },
        });
      }
    }

    for (const entity of entities) {
      docs.push({
        docId: `entity:${entity.id}`,
        doc: {
          type: 'entity',
          id: entity.id,
          ownerId: entity.createdById,
          investigationId: entity.investigations[0]?.investigationId ?? null,
          entityId: entity.id,
          title: entity.value,
          content: `${entity.value} ${entity.kind}`,
          kind: entity.kind,
          severity: null,
          createdAt: entity.createdAt.toISOString(),
        },
      });
    }

    for (const f of findings) {
      docs.push({
        docId: `finding:${f.id}`,
        doc: {
          type: 'finding',
          id: f.id,
          ownerId: f.entity.createdById,
          investigationId: f.entity.investigations[0]?.investigationId ?? null,
          entityId: f.entityId,
          title: f.title,
          content: `${f.source} ${f.type} ${f.entity.value} ${f.description}`,
          kind: f.type,
          severity: f.severity,
          createdAt: f.createdAt.toISOString(),
        },
      });
    }

    for (const r of providerResults) {
      const serialized = safeJsonStringify(r.data, MAX_PROVIDER_DATA_BYTES);
      docs.push({
        docId: `provider_result:${r.id}`,
        doc: {
          type: 'provider_result',
          id: r.id,
          ownerId: r.entity.createdById,
          investigationId: r.entity.investigations[0]?.investigationId ?? null,
          entityId: r.entityId,
          title: `${r.provider} — ${r.entity.value}`,
          content: `${r.provider} ${r.entity.value} ${serialized}`.trim(),
          kind: r.provider,
          severity: null,
          createdAt: r.fetchedAt.toISOString(),
        },
      });
    }

    const ok = await this.bulkIndex(docs);
    if (!ok) {
      return { indexed: 0, engine: 'prisma' };
    }
    return { indexed: docs.length, engine: 'opensearch' };
  }

  async search(
    user: SessionUser,
    query: string,
    type?: string,
    limitRaw?: string,
  ): Promise<SearchResponse> {
    const trimmed = (query ?? '').trim();
    if (!trimmed) {
      return { engine: 'prisma', total: 0, items: [] };
    }

    const normalizedType =
      type && VALID_SEARCH_TYPES.has(type.toLowerCase())
        ? (type.toLowerCase() as SearchDocType)
        : undefined;
    const parsedLimit = limitRaw ? Number(limitRaw) : 25;
    const limit =
      Number.isFinite(parsedLimit) && parsedLimit > 0
        ? Math.min(Math.floor(parsedLimit), 100)
        : 25;

    const osResult = await this.searchOpenSearch(user, trimmed, normalizedType, limit);
    if (osResult) {
      return osResult;
    }

    return this.searchPrismaFallback(user, trimmed, normalizedType, limit);
  }

  private async searchOpenSearch(
    user: SessionUser,
    query: string,
    type: SearchDocType | undefined,
    limit: number,
  ): Promise<SearchResponse | null> {
    try {
      const filters: Record<string, unknown>[] = [];

      if (type) {
        filters.push({ term: { type } });
      }

      if (user.role !== 'ADMIN') {
        const [accessibleInvs, accessibleEntities] = await Promise.all([
          this.prisma.investigation.findMany({
            where: this.accessControl.investigationAccessWhere(user),
            select: { id: true },
          }),
          this.prisma.entity.findMany({
            where: this.accessControl.entityAccessWhere(user),
            select: { id: true },
          }),
        ]);

        const invIds = accessibleInvs.map((i) => i.id);
        const entIds = accessibleEntities.map((e) => e.id);

        const aclShould: Record<string, unknown>[] = [{ term: { ownerId: user.id } }];
        if (invIds.length > 0) {
          aclShould.push({ terms: { investigationId: invIds } });
        }
        if (entIds.length > 0) {
          aclShould.push({ terms: { entityId: entIds } });
        }

        filters.push({
          bool: {
            should: aclShould,
            minimum_should_match: 1,
          },
        });
      }

      const trimmedQuery = query.slice(0, 200);
      const body = {
        size: limit,
        query: {
          bool: {
            must: [
              {
                bool: {
                  should: [
                    {
                      multi_match: {
                        query: trimmedQuery,
                        fields: ['title^3', 'content', 'kind'],
                        fuzziness: 'AUTO',
                      },
                    },
                    {
                      simple_query_string: {
                        query: trimmedQuery,
                        fields: ['title^3', 'content', 'kind'],
                        default_operator: 'AND',
                      },
                    },
                  ],
                  minimum_should_match: 1,
                },
              },
            ],
            filter: filters,
          },
        },
        highlight: {
          fields: {
            title: {},
            content: { fragment_size: 180, number_of_fragments: 1 },
          },
        },
      };

      const res = await fetch(`${this.opensearchUrl}/${INDEX_NAME}/_search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(OPENSEARCH_TIMEOUT_MS),
      });

      if (!res.ok) {
        return null;
      }

      const json = (await res.json()) as {
        hits?: {
          total?: number | { value?: number };
          hits?: Array<{
            _score?: number;
            _source?: SearchDocument;
            highlight?: { title?: string[]; content?: string[] };
          }>;
        };
      };

      const rawHits = json.hits?.hits ?? [];
      const total =
        typeof json.hits?.total === 'number'
          ? json.hits.total
          : (json.hits?.total?.value ?? rawHits.length);

      const items: SearchHit[] = rawHits
        .filter((h) => h._source)
        .map((h) => {
          const src = h._source!;
          const snippet =
            h.highlight?.content?.[0] ||
            h.highlight?.title?.[0] ||
            buildSnippet(src.content, query);
          return {
            type: src.type,
            id: src.id,
            investigationId: src.investigationId ?? null,
            entityId: src.entityId ?? null,
            title: src.title,
            snippet,
            kind: src.kind ?? null,
            severity: src.severity ?? null,
            score: h._score ?? 1,
            createdAt: src.createdAt,
          };
        });

      return { engine: 'opensearch', total, items };
    } catch {
      return null;
    }
  }

  private async searchPrismaFallback(
    user: SessionUser,
    query: string,
    type: SearchDocType | undefined,
    limit: number,
  ): Promise<SearchResponse> {
    const qLower = query.toLowerCase();
    const invAccess = this.accessControl.investigationAccessWhere(user);
    const entAccess = this.accessControl.entityAccessWhere(user);
    const hits: SearchHit[] = [];

    const tasks: Promise<void>[] = [];

    if (!type || type === 'investigation') {
      tasks.push(
        this.prisma.investigation
          .findMany({
            where: {
              ...invAccess,
              OR: [
                { title: { contains: query, mode: 'insensitive' } },
                { description: { contains: query, mode: 'insensitive' } },
                { tags: { has: query } },
              ],
            },
            orderBy: { createdAt: 'desc' },
            take: limit,
          })
          .then((rows) => {
            for (const inv of rows) {
              const titleMatch = inv.title.toLowerCase().includes(qLower);
              hits.push({
                type: 'investigation',
                id: inv.id,
                investigationId: inv.id,
                entityId: null,
                title: inv.title,
                snippet: buildSnippet(
                  [inv.description ?? '', ...inv.tags].filter(Boolean).join(' '),
                  query,
                ),
                kind: inv.status,
                severity: null,
                score: titleMatch ? 3 : 1.5,
                createdAt: inv.createdAt.toISOString(),
              });
            }
          }),
      );
    }

    if (!type || type === 'entity') {
      tasks.push(
        this.prisma.entity
          .findMany({
            where: {
              ...entAccess,
              OR: [
                { value: { contains: query, mode: 'insensitive' } },
                { normalized: { contains: qLower, mode: 'insensitive' } },
              ],
            },
            include: {
              investigations: {
                where: { investigation: invAccess },
                select: { investigationId: true },
                take: 1,
              },
            },
            orderBy: { createdAt: 'desc' },
            take: limit,
          })
          .then((rows) => {
            for (const ent of rows) {
              hits.push({
                type: 'entity',
                id: ent.id,
                investigationId: ent.investigations[0]?.investigationId ?? null,
                entityId: ent.id,
                title: ent.value,
                snippet: `${ent.kind}: ${ent.value}`,
                kind: ent.kind,
                severity: null,
                score: ent.value.toLowerCase() === qLower ? 4 : 2.5,
                createdAt: ent.createdAt.toISOString(),
              });
            }
          }),
      );
    }

    if (!type || type === 'finding') {
      tasks.push(
        this.prisma.finding
          .findMany({
            where: {
              entity: entAccess,
              OR: [
                { title: { contains: query, mode: 'insensitive' } },
                { description: { contains: query, mode: 'insensitive' } },
                { type: { contains: query, mode: 'insensitive' } },
                { source: { contains: query, mode: 'insensitive' } },
              ],
            },
            include: {
              entity: {
                select: {
                  value: true,
                  investigations: {
                    where: { investigation: invAccess },
                    select: { investigationId: true },
                    take: 1,
                  },
                },
              },
            },
            orderBy: { createdAt: 'desc' },
            take: limit,
          })
          .then((rows) => {
            for (const f of rows) {
              hits.push({
                type: 'finding',
                id: f.id,
                investigationId: f.entity.investigations[0]?.investigationId ?? null,
                entityId: f.entityId,
                title: f.title,
                snippet: buildSnippet(
                  `[${f.source}/${f.type}] ${f.description}`,
                  query,
                ),
                kind: f.type,
                severity: f.severity,
                score: 2,
                createdAt: f.createdAt.toISOString(),
              });
            }
          }),
      );
    }

    if (!type || type === 'provider_result') {
      tasks.push(
        this.prisma.providerResult
          .findMany({
            where: { entity: entAccess },
            include: {
              entity: {
                select: {
                  value: true,
                  investigations: {
                    where: { investigation: invAccess },
                    select: { investigationId: true },
                    take: 1,
                  },
                },
              },
            },
            orderBy: { fetchedAt: 'desc' },
            take: 250,
          })
          .then((rows) => {
            let matchedCount = 0;
            for (const r of rows) {
              if (matchedCount >= limit) break;
              const serialized = safeJsonStringify(r.data, MAX_PROVIDER_DATA_BYTES);
              const haystack = `${r.provider} ${r.entity.value} ${serialized}`;
              if (!haystack.toLowerCase().includes(qLower)) continue;
              matchedCount++;
              hits.push({
                type: 'provider_result',
                id: r.id,
                investigationId: r.entity.investigations[0]?.investigationId ?? null,
                entityId: r.entityId,
                title: `${r.provider} — ${r.entity.value}`,
                snippet: buildSnippet(serialized || r.provider, query),
                kind: r.provider,
                severity: null,
                score: 1.2,
                createdAt: r.fetchedAt.toISOString(),
              });
            }
          }),
      );
    }

    if (!type || type === 'note') {
      tasks.push(
        this.prisma.graphState
          .findMany({
            where: { investigation: invAccess },
            include: {
              investigation: { select: { id: true, title: true } },
            },
            take: 100,
          })
          .then((states) => {
            for (const st of states) {
              const notes = extractGraphNotes(st.data);
              for (const note of notes) {
                const combined = `${note.title} ${note.content}`;
                if (!combined.toLowerCase().includes(qLower)) continue;
                hits.push({
                  type: 'note',
                  id: `${st.investigationId}:${note.id}`,
                  investigationId: st.investigationId,
                  entityId: null,
                  title: note.title,
                  snippet: buildSnippet(note.content, query),
                  kind: 'NOTE',
                  severity: null,
                  score: 1.5,
                  createdAt: st.updatedAt.toISOString(),
                });
              }
            }
          }),
      );
    }

    await Promise.all(tasks);

    hits.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.createdAt.localeCompare(a.createdAt);
    });

    return {
      engine: 'prisma',
      total: hits.length,
      items: hits.slice(0, limit),
    };
  }

  private async bulkIndex(
    docs: Array<{ docId: string; doc: SearchDocument }>,
  ): Promise<boolean> {
    if (docs.length === 0) return true;

    const chunkSize = 200;
    try {
      for (let i = 0; i < docs.length; i += chunkSize) {
        const chunk = docs.slice(i, i + chunkSize);
        const lines: string[] = [];
        for (const item of chunk) {
          lines.push(JSON.stringify({ index: { _index: INDEX_NAME, _id: item.docId } }));
          lines.push(JSON.stringify(item.doc));
        }
        const payload = `${lines.join('\n')}\n`;

        const res = await fetch(`${this.opensearchUrl}/_bulk`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-ndjson' },
          body: payload,
          signal: AbortSignal.timeout(10000),
        });

        if (!res.ok) {
          this.logger.warn(`OpenSearch _bulk returned HTTP ${res.status}`);
          return false;
        }
      }
      return true;
    } catch (err) {
      this.logger.warn(`OpenSearch _bulk failed: ${(err as Error).message}`);
      return false;
    }
  }
}
