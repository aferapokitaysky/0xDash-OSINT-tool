import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { normalizeEntityValue } from '../../common/normalize-entity';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { PrismaService } from '../prisma/prisma.service';
import { ProviderRegistry } from './provider.registry';
import { EventsGateway } from '../events/events.gateway';
import { WatchlistsService } from '../watchlists/watchlists.service';
import { SearchService } from '../search/search.service';
import {
  EnrichmentOutcome,
  ProviderResultEnvelope,
  WsEnrichmentCompletedPayload,
  WsEnrichmentProgressPayload,
  WsEnrichmentProviderCompletedPayload,
  WsEnrichmentStartedPayload,
  WsEvent,
} from '@osint/types';

@Processor('enrichment')
@Injectable()
export class EnrichmentProcessor extends WorkerHost implements OnModuleDestroy {
  private readonly logger = new Logger(EnrichmentProcessor.name);
  private readonly redis: Redis | null;
  private readonly cacheTtlSec: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly providerRegistry: ProviderRegistry,
    private readonly eventsGateway: EventsGateway,
    private readonly configService: ConfigService,
    private readonly watchlistsService: WatchlistsService,
    private readonly searchService: SearchService,
  ) {
    super();
    const redisUrl = this.configService.get<string>('REDIS_URL') || 'redis://localhost:6379';
    this.cacheTtlSec = Number(this.configService.get<string>('PROVIDER_CACHE_TTL_SECONDS') || 1800);
    let client: Redis | null = null;
    try {
      client = new Redis(redisUrl, { maxRetriesPerRequest: 1, lazyConnect: true });
      client.on('error', () => {});
    } catch {
      client = null;
    }
    this.redis = client;
  }

  async onModuleDestroy() {
    if (this.redis) {
      await this.redis.quit().catch(() => {});
    }
  }

  private cacheKey(providerName: string, entityKind: string, value: string): string {
    return `osint:provider-cache:v2:${providerName}:${entityKind}:${normalizeEntityValue(entityKind, value)}`;
  }

  private async getCachedResult(key: string): Promise<ProviderResultEnvelope | null> {
    if (!this.redis || this.cacheTtlSec <= 0) return null;
    try {
      const raw = await this.redis.get(key);
      if (!raw) return null;
      return JSON.parse(raw) as ProviderResultEnvelope;
    } catch {
      return null;
    }
  }

  private async setCachedResult(key: string, envelope: ProviderResultEnvelope): Promise<void> {
    if (!this.redis || this.cacheTtlSec <= 0) return;
    if (envelope.status !== 'OK' && envelope.status !== 'NOT_FOUND') return;
    try {
      await this.redis.set(key, JSON.stringify(envelope), 'EX', this.cacheTtlSec);
    } catch {
      // Cache write failures are non-fatal
    }
  }

  async process(job: Job<any, any, string>): Promise<any> {
    this.logger.log(`Processing enrichment job ${job.id} for entity ${job.data.entityId}`);
    const { entityId, entityKind, value, requestedProviders, forceRefresh } = job.data;
    const jobId = String(job.id);
    const room = `entity:${entityId}`;

    const availableProviders = this.providerRegistry.getProvidersForEntity(entityKind);
    const providersToRun = requestedProviders
      ? availableProviders.filter((p) => requestedProviders.includes(p.meta.name))
      : availableProviders;

    this.eventsGateway.emitToRoom(room, WsEvent.EnrichmentStarted, {
      jobId,
      entityId,
      providers: providersToRun.map((p) => p.meta.name),
    } satisfies WsEnrichmentStartedPayload);

    if (providersToRun.length === 0) {
      this.logger.warn(`No suitable providers found for ${entityKind} / ${value}`);
      this.emitCompleted(room, jobId, entityId, 'failed');
      return { successCount: 0, errorCount: 0 };
    }

    let successCount = 0;
    let errorCount = 0;
    let completed = 0;
    const total = providersToRun.length;

    await Promise.allSettled(
      providersToRun.map(async (provider) => {
        try {
          const cKey = this.cacheKey(provider.meta.name, entityKind, value);
          let resultEnvelope = !forceRefresh ? await this.getCachedResult(cKey) : null;
          if (resultEnvelope) {
            resultEnvelope = { ...resultEnvelope, durationMs: 0 };
          } else {
            resultEnvelope = await provider.run({ entityKind, value });
            await this.setCachedResult(cKey, resultEnvelope);
          }

          const providerResult = await this.prisma.providerResult.create({
            data: {
              entityId,
              provider: provider.meta.name,
              status: resultEnvelope.status,
              durationMs: resultEnvelope.durationMs,
              data: resultEnvelope.data as any,
              error: resultEnvelope.error,
              fetchedAt: new Date(resultEnvelope.fetchedAt),
            },
          });

          let findingCount = 0;
          if (resultEnvelope.riskSignals?.length) {
            for (const signal of resultEnvelope.riskSignals) {
              const existingFinding = await this.prisma.finding.findFirst({
                where: {
                  entityId,
                  source: provider.meta.name,
                  type: signal.type,
                  description: signal.description,
                },
                select: { id: true },
              });
              if (existingFinding) {
                await this.prisma.finding.update({
                  where: { id: existingFinding.id },
                  data: { severity: signal.severity as any, score: signal.score },
                });
              } else {
                await this.prisma.finding.create({
                  data: {
                    entityId,
                    source: provider.meta.name,
                    type: signal.type,
                    severity: signal.severity as any,
                    score: signal.score,
                    title: `${signal.severity} signal from ${provider.meta.name}`,
                    description: signal.description,
                  },
                });
                findingCount++;
              }
            }
          }

          let relationCount = 0;
          if (resultEnvelope.relatedEntities?.length) {
            for (const rel of resultEnvelope.relatedEntities) {
              const relNormalized = rel.value ? normalizeEntityValue(rel.kind, rel.value) : '';
              if (!relNormalized) continue;

              try {
                let toEntity: { id: string } | null = null;
                try {
                  toEntity = await this.prisma.entity.upsert({
                    where: { kind_normalized: { kind: rel.kind as any, normalized: relNormalized } },
                    update: {},
                    create: {
                      kind: rel.kind as any,
                      value: rel.value.trim(),
                      normalized: relNormalized,
                      createdById: job.data.requestedBy,
                    },
                    select: { id: true },
                  });
                } catch (err: any) {
                  // Concurrent providers may race on unique (kind, normalized) — recover cleanly
                  if (err?.code === 'P2002') {
                    toEntity = await this.prisma.entity.findUnique({
                      where: { kind_normalized: { kind: rel.kind as any, normalized: relNormalized } },
                      select: { id: true },
                    });
                  } else {
                    throw err;
                  }
                }

                if (!toEntity || toEntity.id === entityId) continue;

                try {
                  await this.prisma.entityRelation.upsert({
                    where: {
                      fromId_toId_relation_source: {
                        fromId: entityId,
                        toId: toEntity.id,
                        relation: rel.relation,
                        source: provider.meta.name,
                      },
                    },
                    update: { confidence: rel.confidence },
                    create: {
                      fromId: entityId,
                      toId: toEntity.id,
                      relation: rel.relation,
                      source: provider.meta.name,
                      confidence: rel.confidence,
                    },
                  });
                  relationCount++;
                } catch (relErr: any) {
                  if (relErr?.code !== 'P2002') throw relErr;
                }
              } catch (itemErr: any) {
                this.logger.warn(
                  `Skipping related entity "${rel.value}" (${rel.kind}) from ${provider.meta.name}: ${itemErr?.message ?? itemErr}`,
                );
              }
            }
          }

          if (resultEnvelope.status === 'ERROR' || resultEnvelope.status === 'RATE_LIMITED') {
            errorCount++;
          } else {
            successCount++;
          }
          completed++;
          await job.updateProgress(Math.round((completed / total) * 100)).catch(() => {});
          this.eventsGateway.emitToRoom(room, WsEvent.EnrichmentProviderCompleted, {
            jobId,
            entityId,
            provider: provider.meta.name,
            status: resultEnvelope.status,
            resultId: providerResult.id,
            findingCount,
            relationCount,
          } satisfies WsEnrichmentProviderCompletedPayload);
        } catch (error) {
          this.logger.error(`Provider ${provider.meta.name} failed:`, error as Error);
          errorCount++;
          completed++;
          await job.updateProgress(Math.round((completed / total) * 100)).catch(() => {});
          this.eventsGateway.emitToRoom(room, WsEvent.EnrichmentProviderCompleted, {
            jobId,
            entityId,
            provider: provider.meta.name,
            status: 'ERROR',
            resultId: null,
            findingCount: 0,
            relationCount: 0,
          } satisfies WsEnrichmentProviderCompletedPayload);
        } finally {
          this.eventsGateway.emitToRoom(room, WsEvent.EnrichmentProgress, {
            jobId,
            entityId,
            completed,
            total,
          } satisfies WsEnrichmentProgressPayload);
        }
      }),
    );

    await job.updateProgress(100);
    const outcome: EnrichmentOutcome = successCount === 0 ? 'failed' : errorCount > 0 ? 'partial' : 'completed';
    this.emitCompleted(room, jobId, entityId, outcome);
    this.logger.log(`Job ${job.id} done. Success: ${successCount}, Errors: ${errorCount}`);

    // Trigger Watchlist evaluation & OpenSearch re-indexing asynchronously
    void this.watchlistsService.evaluateForEntity(entityId).catch((err) => {
      this.logger.warn(`Watchlist evaluation failed for ${entityId}: ${(err as Error).message}`);
    });
    void this.searchService.indexEntity(entityId).catch(() => {});

    return { totalProviders: providersToRun.length, successCount, errorCount };
  }

  private emitCompleted(room: string, jobId: string, entityId: string, status: EnrichmentOutcome) {
    this.eventsGateway.emitToRoom(room, WsEvent.EnrichmentCompleted, {
      jobId,
      entityId,
      status,
      completedAt: new Date().toISOString(),
    } satisfies WsEnrichmentCompletedPayload);
  }
}
