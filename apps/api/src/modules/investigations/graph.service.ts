import { ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { Role, SessionUser } from '@osint/types';
import { AccessControlService } from '../../common/access-control.service';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../events/events.gateway';

@Injectable()
export class GraphService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessControl: AccessControlService,
    @Optional() private readonly eventsGateway?: EventsGateway,
  ) {}

  private async assertAccess(investigationId: string, user?: SessionUser) {
    const investigation = await this.prisma.investigation.findUnique({
      where: { id: investigationId },
      select: { id: true, ownerId: true },
    });
    if (!investigation) {
      throw new NotFoundException('Investigation not found');
    }
    if (user && user.role !== Role.ADMIN && investigation.ownerId !== user.id) {
      throw new ForbiddenException('Access denied to this investigation');
    }
    return investigation;
  }

  async getGraphData(investigationId: string, user: SessionUser, depthRaw?: string, confidenceRaw?: string) {
    await this.assertAccess(investigationId, user);
    const parsedDepth = Number(depthRaw ?? 1);
    const depth = Number.isFinite(parsedDepth) ? Math.min(3, Math.max(1, Math.floor(parsedDepth))) : 1;
    const parsedConfidence = Number(confidenceRaw ?? 0);
    const minConfidence = Number.isFinite(parsedConfidence) ? Math.min(1, Math.max(0, parsedConfidence)) : 0;
    const seeds = await this.prisma.investigationEntity.findMany({
      where: { investigationId }, select: { entityId: true },
    });
    const visited = new Set(seeds.map((seed) => seed.entityId));
    const edges = new Map<string, {
      id: string; source: string; target: string; relation: string; confidence: number; sourceName: string;
    }>();
    let frontier = [...visited];
    const accessible = this.accessControl.entityAccessWhere(user);
    for (let hop = 0; hop < depth && frontier.length; hop++) {
      const relations = await this.prisma.entityRelation.findMany({
        where: {
          confidence: { gte: minConfidence },
          OR: [{ fromId: { in: frontier } }, { toId: { in: frontier } }],
          from: accessible, to: accessible,
        },
        orderBy: { id: 'asc' }, take: 1000,
      });
      const next: string[] = [];
      for (const relation of relations) {
        edges.set(relation.id, {
          id: relation.id, source: relation.fromId, target: relation.toId,
          relation: relation.relation, confidence: relation.confidence, sourceName: relation.source,
        });
        for (const id of [relation.fromId, relation.toId]) {
          if (!visited.has(id)) { visited.add(id); next.push(id); }
        }
      }
      frontier = next;
    }
    const entities = await this.prisma.entity.findMany({
      where: { id: { in: [...visited] }, ...accessible },
      select: { id: true, value: true, kind: true, findings: { select: { score: true } } },
    });
    return {
      nodes: entities.map((entity) => ({
        id: entity.id, label: entity.value, kind: entity.kind,
        riskScore: entity.findings.reduce((sum, finding) => sum + finding.score, 0),
      })),
      edges: [...edges.values()],
    };
  }

  async saveState(investigationId: string, data: any, user?: SessionUser) {
    await this.assertAccess(investigationId, user);

    const saved = await this.prisma.graphState.upsert({
      where: { investigationId },
      update: { data },
      create: {
        investigationId,
        data,
      },
    });

    this.eventsGateway?.emitToRoom(`investigation:${investigationId}`, 'board.updated', {
      investigationId,
      reason: 'graph.saved',
      at: Date.now(),
    });

    return saved;
  }

  async getState(investigationId: string, user?: SessionUser) {
    await this.assertAccess(investigationId, user);
    const accessibleEntity = user ? this.accessControl.entityAccessWhere(user) : undefined;
    const [links, saved] = await Promise.all([
      this.prisma.investigationEntity.findMany({
        where: { investigationId },
        include: {
          entity: {
            include: {
              findings: { orderBy: { createdAt: 'desc' }, take: 20 },
              results: { orderBy: { fetchedAt: 'desc' }, take: 15 },
              outRelations: {
                ...(accessibleEntity ? { where: { to: accessibleEntity } } : {}),
                include: {
                  to: {
                    include: {
                      findings: { orderBy: { createdAt: 'desc' }, take: 10 },
                      results: { orderBy: { fetchedAt: 'desc' }, take: 15 },
                    },
                  },
                },
              },
              inRelations: {
                ...(accessibleEntity ? { where: { from: accessibleEntity } } : {}),
                include: {
                  from: {
                    include: {
                      findings: { orderBy: { createdAt: 'desc' }, take: 10 },
                      results: { orderBy: { fetchedAt: 'desc' }, take: 15 },
                    },
                  },
                },
              },
            },
          },
        },
      }),
      this.prisma.graphState.findUnique({
        where: { investigationId },
      }),
    ]);

    const nodeMap = new Map<string, {
      id: string;
      label: string;
      kind: string;
      riskScore: number;
      notes?: string;
      results?: Array<{ id: string; provider: string; status: string; data?: unknown; error?: string; durationMs: number; fetchedAt: string }>;
      findings?: Array<{ id: string; source: string; severity: string; title: string; description: string; score: number }>;
    }>();
    const edgeMap = new Map<string, { id: string; source: string; target: string; relation: string; confidence: number; sourceName: string }>();

    for (const link of links) {
      const e = link.entity;
      const formatEntityNode = (
        ent: {
          id: string;
          value: string;
          kind: string;
          results: Array<{ id: string; provider: string; status: string; data: unknown; error: string | null; durationMs: number; fetchedAt: Date }>;
          findings: Array<{ id: string; source: string; severity: string; title: string; description: string; score: number }>;
        },
        notes?: string,
      ) => {
        const latestByProvider = new Map<string, (typeof ent.results)[number]>();
        for (const r of ent.results) {
          if (!latestByProvider.has(r.provider)) latestByProvider.set(r.provider, r);
        }
        return {
          id: ent.id,
          label: ent.value,
          kind: ent.kind,
          riskScore: ent.findings.reduce((sum, f) => sum + (f.score ?? 0), 0),
          notes,
          results: Array.from(latestByProvider.values()).map((r) => ({
            id: r.id,
            provider: r.provider,
            status: r.status,
            data: r.data,
            error: r.error ?? undefined,
            durationMs: r.durationMs,
            fetchedAt: r.fetchedAt.toISOString(),
          })),
          findings: ent.findings.map((f) => ({
            id: f.id,
            source: f.source,
            severity: f.severity,
            title: f.title,
            description: f.description,
            score: f.score,
          })),
        };
      };

      nodeMap.set(e.id, formatEntityNode(e, link.notes ?? undefined));

      for (const rel of e.outRelations) {
        if (rel.to && !nodeMap.has(rel.to.id)) {
          nodeMap.set(rel.to.id, formatEntityNode(rel.to));
        }
        edgeMap.set(rel.id, {
          id: rel.id,
          source: rel.fromId,
          target: rel.toId,
          relation: rel.relation,
          confidence: rel.confidence,
          sourceName: rel.source,
        });
      }

      for (const rel of e.inRelations) {
        if (rel.from && !nodeMap.has(rel.from.id)) {
          nodeMap.set(rel.from.id, formatEntityNode(rel.from));
        }
        edgeMap.set(rel.id, {
          id: rel.id,
          source: rel.fromId,
          target: rel.toId,
          relation: rel.relation,
          confidence: rel.confidence,
          sourceName: rel.source,
        });
      }
    }

    const savedData = (saved?.data && typeof saved.data === 'object' ? saved.data : {}) as Record<string, unknown>;
    return {
      ...savedData,
      nodes: Array.from(nodeMap.values()),
      edges: Array.from(edgeMap.values()),
    };
  }

  /**
   * Auto-cleanup garbage from an investigation & (optionally for ADMIN) orphaned DB entities:
   * 1. Deduplicates ProviderResult rows per (entityId, provider), keeping only the latest OK result.
   * 2. Removes noisy failed/empty ProviderResult rows (ERROR, NOT_FOUND, RATE_LIMITED, DISABLED).
   * 3. Prunes stale ghost IDs from GraphState.data (positions, hiddenIds, pinnedIds, cardColors,
   *    cardConfidence, aiCreatedIds, manualEdges, clusters).
   * 4. For ADMIN with pruneOrphans=true, removes orphaned Entities not attached to any investigation.
   */
  async cleanupBoard(
    investigationId: string,
    user: SessionUser,
    opts?: {
      dryRun?: boolean;
      deduplicateResults?: boolean;
      removeFailedResults?: boolean;
      pruneGraphGhosts?: boolean;
      pruneOrphans?: boolean;
    },
  ) {
    const allowed = await this.accessControl.canAccessInvestigation(user, investigationId);
    if (!allowed) throw new ForbiddenException('Access denied to this investigation');

    const dryRun = Boolean(opts?.dryRun);
    const doDeduplicate = opts?.deduplicateResults !== false;
    const doRemoveFailed = opts?.removeFailedResults !== false;
    const doPruneGhosts = opts?.pruneGraphGhosts !== false;
    const doPruneOrphans = Boolean(opts?.pruneOrphans) && user.role === 'ADMIN';

    const stateBefore = (await this.getState(investigationId, user)) as {
      nodes: Array<{ id: string; results?: Array<{ id: string }> }>;
      [key: string]: unknown;
    };
    const boardEntityIds = stateBefore.nodes.map((n) => n.id);
    // For non-ADMIN users, only allow deleting ProviderResult rows on entities
    // that are NOT attached to any other user's investigation (prevents cross-tenant data loss).
    let deletableEntityIds = boardEntityIds;
    if (user.role !== 'ADMIN' && boardEntityIds.length > 0 && typeof this.prisma.investigationEntity?.findMany === 'function') {
      const foreignLinks = await this.prisma.investigationEntity.findMany({
        where: {
          entityId: { in: boardEntityIds },
          investigation: { ownerId: { not: user.id } },
        },
        select: { entityId: true },
      });
      const sharedWithOthers = new Set(foreignLinks.map((l) => l.entityId));
      deletableEntityIds = boardEntityIds.filter((id) => !sharedWithOthers.has(id));
    }

    let removedFailedResults = 0;
    let deduplicatedResults = 0;
    const failedIdsToRemove: string[] = [];
    const dupIdsToRemove: string[] = [];
    const survivingResultIds = new Set<string>();

    if (deletableEntityIds.length > 0) {
      const allResults = await this.prisma.providerResult.findMany({
        where: { entityId: { in: deletableEntityIds } },
        orderBy: { fetchedAt: 'desc' },
        select: { id: true, entityId: true, provider: true, status: true },
      });

      const failedStatuses = new Set(['ERROR', 'NOT_FOUND', 'RATE_LIMITED', 'DISABLED']);
      const seen = new Set<string>();

      for (const r of allResults) {
        if (doRemoveFailed && failedStatuses.has(String(r.status))) {
          failedIdsToRemove.push(r.id);
          continue;
        }
        if (doDeduplicate) {
          const key = `${r.entityId}|${r.provider}`;
          if (seen.has(key)) {
            dupIdsToRemove.push(r.id);
            continue;
          }
          seen.add(key);
        }
        survivingResultIds.add(r.id);
      }

      removedFailedResults = failedIdsToRemove.length;
      deduplicatedResults = dupIdsToRemove.length;

      if (!dryRun) {
        const toDelete = [...failedIdsToRemove, ...dupIdsToRemove];
        if (toDelete.length > 0) {
          await this.prisma.providerResult.deleteMany({
            where: { id: { in: toDelete } },
          });
        }
      }
    }

    // Orphans preview (always computed for ADMIN so dryRun shows exact count + sample)
    let prunedOrphanedEntities = 0;
    let orphanSamples: Array<{ kind: string; value: string }> = [];
    if (user.role === 'ADMIN') {
      const orphans = await this.prisma.entity.findMany({
        where: { investigations: { none: {} } },
        select: { id: true, kind: true, value: true },
        orderBy: { updatedAt: 'desc' },
      });
      if (dryRun || doPruneOrphans) {
        prunedOrphanedEntities = orphans.length;
        orphanSamples = orphans.slice(0, 8).map((o) => ({ kind: String(o.kind), value: o.value }));
      }
      if (!dryRun && doPruneOrphans && orphans.length > 0) {
        await this.prisma.entity.deleteMany({
          where: { id: { in: orphans.map((o) => o.id) } },
        });
      }
    }

    // Compute valid IDs after removals (including older kept OK results when a newer ERROR was removed)
    const removedResSet = new Set([...failedIdsToRemove, ...dupIdsToRemove]);
    const validIds = new Set<string>();
    for (const rid of survivingResultIds) validIds.add(`res-${rid}`);
    for (const n of stateBefore.nodes) {
      validIds.add(n.id);
      for (const r of n.results ?? []) {
        if (!removedResSet.has(r.id)) {
          validIds.add(`res-${r.id}`);
          validIds.add(`map-${r.id}`);
        }
      }
    }

    const savedRow = await this.prisma.graphState.findUnique({ where: { investigationId } });
    let prunedGraphKeys = 0;
    let prunedManualEdges = 0;

    if (doPruneGhosts && savedRow?.data && typeof savedRow.data === 'object') {
      const data = { ...(savedRow.data as Record<string, unknown>) };

      const notes = Array.isArray(data.notes) ? data.notes : [];
      for (const note of notes) {
        if (note && typeof note === 'object' && typeof (note as any).id === 'string') {
          validIds.add((note as any).id);
        }
      }
      const maps = Array.isArray(data.maps) ? data.maps : [];
      for (const m of maps) {
        if (m && typeof m === 'object' && typeof (m as any).id === 'string') {
          validIds.add((m as any).id);
        }
      }

      const pruneRecord = (key: string) => {
        const rec = data[key];
        if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return;
        const next: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(rec as Record<string, unknown>)) {
          if (validIds.has(k)) next[k] = v;
          else prunedGraphKeys += 1;
        }
        data[key] = next;
      };

      const pruneIdArray = (key: string) => {
        const arr = data[key];
        if (!Array.isArray(arr)) return;
        const next = arr.filter((id) => typeof id === 'string' && validIds.has(id));
        prunedGraphKeys += arr.length - next.length;
        data[key] = next;
      };

      pruneRecord('positions');
      pruneRecord('cardColors');
      pruneRecord('cardConfidence');
      pruneIdArray('hiddenIds');
      pruneIdArray('pinnedIds');

      if (Array.isArray(data.clusters)) {
        const nextClusters: any[] = [];
        for (const cl of data.clusters) {
          if (!cl || typeof cl !== 'object') continue;
          const cardIds = Array.isArray((cl as any).cardIds)
            ? (cl as any).cardIds.filter((cid: unknown) => typeof cid === 'string' && validIds.has(cid))
            : [];
          if (cardIds.length > 0) {
            nextClusters.push({ ...(cl as any), cardIds });
            if (typeof (cl as any).id === 'string') validIds.add((cl as any).id);
          } else {
            prunedGraphKeys += 1;
          }
        }
        data.clusters = nextClusters;
      }

      pruneIdArray('aiCreatedIds');

      if (Array.isArray(data.manualEdges)) {
        const nextEdges = data.manualEdges.filter(
          (e: any) => e && validIds.has(e.source) && validIds.has(e.target),
        );
        prunedManualEdges = data.manualEdges.length - nextEdges.length;
        data.manualEdges = nextEdges;
      }

      if (!dryRun && (prunedGraphKeys > 0 || prunedManualEdges > 0)) {
        await this.prisma.graphState.update({
          where: { investigationId },
          data: { data: data as any },
        });
      }
    }

    if (!dryRun) {
      await this.prisma.activityLog.create({
        data: {
          actorId: user.id,
          action: 'graph.cleanup',
          targetType: 'Investigation',
          targetId: investigationId,
          metadata: {
            deduplicatedResults,
            removedFailedResults,
            prunedGraphKeys,
            prunedManualEdges,
            prunedOrphanedEntities,
          },
        },
      }).catch(() => null);
    }

    return {
      ok: true,
      dryRun,
      deduplicatedResults,
      removedFailedResults,
      prunedGraphKeys,
      prunedManualEdges,
      prunedOrphanedEntities,
      orphanSamples,
    };
  }
}
