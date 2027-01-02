import { parseLimit, sliceCursorPage } from '../../common/pagination';
import { normalizeEntityValue } from '../../common/normalize-entity';
import { BadRequestException, Injectable, ForbiddenException, NotFoundException, Optional } from '@nestjs/common';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import { AccessControlService } from '../../common/access-control.service';
import { ProvidersService } from '../providers/providers.service';
import { ProviderRegistry } from '../providers/provider.registry';
import { GraphService } from './graph.service';
import { EventsGateway } from '../events/events.gateway';
import { SearchService } from '../search/search.service';
import { AttachEntityDto, CreateInvestigationDto, SessionUser } from '@osint/types';

@Injectable()
export class InvestigationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessControl: AccessControlService,
    private readonly providersService: ProvidersService,
    private readonly providerRegistry: ProviderRegistry,
    private readonly graphService: GraphService,
    @Optional() private readonly eventsGateway?: EventsGateway,
    @Optional() private readonly searchService?: SearchService,
  ) {}

  async create(dto: CreateInvestigationDto, user: SessionUser) {
    const created = await this.prisma.investigation.create({
      data: {
        title: dto.title,
        description: dto.description,
        tags: dto.tags || [],
        ownerId: user.id,
      },
    });

    await this.prisma.activityLog.create({
      data: {
        actorId: user.id,
        action: 'investigation.create',
        targetType: 'Investigation',
        targetId: created.id,
        metadata: { title: created.title },
      },
    });

    return created;
  }

  private async attachFindingsCounts<
    T extends { id: string; _count?: { entities?: number; evidence?: number; alerts?: number } },
  >(rows: T[]) {
    if (rows.length === 0) return [];
    const invIds = rows.map((r) => r.id);
    const links = await this.prisma.investigationEntity.findMany({
      where: { investigationId: { in: invIds } },
      select: {
        investigationId: true,
        entity: { select: { _count: { select: { findings: true } } } },
      },
    });
    const findingsByInv = new Map<string, number>();
    for (const link of links) {
      const cnt = link.entity?._count?.findings ?? 0;
      if (cnt > 0) {
        findingsByInv.set(link.investigationId, (findingsByInv.get(link.investigationId) ?? 0) + cnt);
      }
    }
    return rows.map((row) => ({
      ...row,
      _count: {
        entities: row._count?.entities ?? 0,
        evidence: row._count?.evidence ?? 0,
        alerts: row._count?.alerts ?? 0,
        findings: findingsByInv.get(row.id) ?? 0,
      },
    }));
  }

  async findAll(user: SessionUser) {
    const rows = await this.prisma.investigation.findMany({
      where: this.accessControl.investigationAccessWhere(user),
      orderBy: { updatedAt: 'desc' },
      include: {
        owner: { select: { displayName: true } },
        _count: { select: { entities: true, evidence: true, alerts: true } },
      },
    });
    return this.attachFindingsCounts(rows);
  }

  async findPage(user: SessionUser, cursor?: string, limit?: string) {
    const take = parseLimit(limit);
    const where = this.accessControl.investigationAccessWhere(user);
    const [rows, total] = await Promise.all([
      this.prisma.investigation.findMany({
        where, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], take: take + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        include: {
          owner: { select: { displayName: true } },
          _count: { select: { entities: true, evidence: true, alerts: true } },
        },
      }),
      this.prisma.investigation.count({ where }),
    ]);
    const page = sliceCursorPage(rows, take);
    const items = await this.attachFindingsCounts(page.items);
    return { ...page, items, total };
  }

  async findOne(id: string, user: SessionUser) {
    const investigation = await this.prisma.investigation.findUnique({
      where: { id },
      include: {
        owner: { select: { displayName: true } },
        entities: {
          include: { entity: { include: { _count: { select: { findings: true } } } } },
          orderBy: { addedAt: 'desc' },
        },
        evidence: true,
        alerts: { orderBy: { createdAt: 'desc' } },
      },
    });

    if (!investigation) {
      throw new NotFoundException(`Investigation ${id} not found`);
    }

    const allowed = await this.accessControl.canAccessInvestigation(user, id);
    if (!allowed) {
      throw new ForbiddenException('Access denied to this investigation');
    }

    const findingsCount = investigation.entities.reduce(
      (sum, link) => sum + (link.entity?._count?.findings ?? 0),
      0,
    );

    return {
      ...investigation,
      _count: {
        entities: investigation.entities.length,
        evidence: investigation.evidence.length,
        alerts: investigation.alerts.length,
        findings: findingsCount,
      },
    };
  }

  async update(
    id: string,
    body: { title?: string; description?: string; tags?: string[]; status?: string },
    user: SessionUser,
  ) {
    const allowed = await this.accessControl.canAccessInvestigation(user, id);
    if (!allowed) {
      throw new ForbiddenException('Access denied to this investigation');
    }

    const VALID_STATUSES = new Set(['OPEN', 'IN_PROGRESS', 'CLOSED', 'ARCHIVED']);
    if (body.status !== undefined && !VALID_STATUSES.has(body.status)) {
      throw new BadRequestException(`Invalid status: ${body.status}`);
    }

    return this.prisma.investigation.update({
      where: { id },
      data: {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.tags !== undefined ? { tags: body.tags } : {}),
        ...(body.status !== undefined ? { status: body.status as any } : {}),
      },
      include: {
        owner: { select: { displayName: true } },
        _count: { select: { entities: true, evidence: true, alerts: true } },
      },
    });
  }

  async remove(id: string, user: SessionUser) {
    const allowed = await this.accessControl.canAccessInvestigation(user, id);
    if (!allowed) {
      throw new ForbiddenException('Access denied to this investigation');
    }

    // Collect uploaded evidence files before DB cascade deletes them
    const evidenceFiles = await this.prisma.evidence.findMany({
      where: { investigationId: id, storagePath: { not: null } },
      select: { storagePath: true },
    });

    await this.prisma.investigation.delete({ where: { id } });

    // Best-effort cleanup of uploaded files confined to EVIDENCE_DIR
    const evidenceDir = path.resolve(process.env.EVIDENCE_DIR || path.join(process.cwd(), 'data', 'evidence'));
    for (const ev of evidenceFiles) {
      if (!ev.storagePath) continue;
      const resolved = path.resolve(ev.storagePath);
      if (resolved.startsWith(evidenceDir + path.sep)) {
        await fs.unlink(resolved).catch(() => undefined);
      }
    }

    // Remove persisted AI chat history for this investigation
    await this.prisma.systemSetting.deleteMany({ where: { key: `ai.chat.${id}` } }).catch(() => undefined);

    // Prune entities that became completely unreachable from any remaining investigation or wallet monitor
    const prunedIds: string[] = [];
    try {
      const deletedRows = await this.prisma.$queryRaw<Array<{ id: string }>>`
        WITH RECURSIVE reach(id) AS (
          SELECT "entityId" FROM "InvestigationEntity"
          UNION
          SELECT "entityId" FROM "WalletMonitor"
          UNION
          SELECT CASE WHEN r."fromId" = reach.id THEN r."toId" ELSE r."fromId" END
          FROM "EntityRelation" r
          JOIN reach ON r."fromId" = reach.id OR r."toId" = reach.id
        )
        DELETE FROM "Entity"
        WHERE id NOT IN (SELECT id FROM reach)
        RETURNING id
      `;
      for (const row of deletedRows) prunedIds.push(row.id);
    } catch {
      // Non-fatal if DB doesn't support CTE or mock client in tests
    }

    // Clean stale OpenSearch documents for the deleted board & pruned entities
    await this.searchService?.deleteInvestigation(id);
    if (prunedIds.length > 0) {
      await this.searchService?.deleteEntities(prunedIds);
    }

    return { deleted: true, id, prunedEntities: prunedIds.length };
  }

  // Upserts the canonical Entity by (kind, normalized) — never moves an
  // existing entity, only attaches/links it — then upserts the
  // investigation-specific join row with this case's notes/tags.
  async attachEntity(investigationId: string, dto: AttachEntityDto, user: SessionUser) {
    const allowed = await this.accessControl.canAccessInvestigation(user, investigationId);
    if (!allowed) {
      throw new ForbiddenException('Access denied to this investigation');
    }

    const normalized = normalizeEntityValue(dto.kind, dto.value);
    const entity = await this.prisma.entity.upsert({
      where: { kind_normalized: { kind: dto.kind as any, normalized } },
      update: {},
      create: {
        kind: dto.kind as any,
        value: dto.value,
        normalized,
        createdById: user.id,
      },
    });

    const link = await this.prisma.investigationEntity.upsert({
      where: { investigationId_entityId: { investigationId, entityId: entity.id } },
      update: { notes: dto.notes, tags: dto.tags },
      create: {
        investigationId,
        entityId: entity.id,
        notes: dto.notes,
        tags: dto.tags ?? [],
        addedById: user.id,
      },
      include: { entity: true },
    });

    await this.prisma.activityLog.create({
      data: {
        actorId: user.id,
        action: 'entity.attach',
        targetType: 'Entity',
        targetId: entity.id,
        metadata: { investigationId, kind: entity.kind, value: entity.value },
      },
    });

    this.eventsGateway?.emitToRoom(`investigation:${investigationId}`, 'board.updated', {
      investigationId,
      reason: 'entity.attached',
      entityId: entity.id,
      at: Date.now(),
    });

    return link;
  }

  async listEntities(investigationId: string, user: SessionUser) {
    const allowed = await this.accessControl.canAccessInvestigation(user, investigationId);
    if (!allowed) {
      throw new ForbiddenException('Access denied to this investigation');
    }

    return this.prisma.investigationEntity.findMany({
      where: { investigationId },
      orderBy: { addedAt: 'desc' },
      include: {
        entity: {
          include: {
            findings: { select: { score: true } },
            results: { select: { fetchedAt: true }, orderBy: { fetchedAt: 'desc' }, take: 1 },
          },
        },
      },
    });
  }

  async entityPage(investigationId: string, user: SessionUser, cursor?: string, limit?: string) {
    if (!(await this.accessControl.canAccessInvestigation(user, investigationId))) {
      throw new ForbiddenException('Access denied to this investigation');
    }
    const take = parseLimit(limit);
    const where = { investigationId };
    const [rows, total] = await Promise.all([
      this.prisma.investigationEntity.findMany({
        where, orderBy: [{ addedAt: 'desc' }, { id: 'desc' }], take: take + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        include: { entity: { include: {
          findings: { select: { score: true } },
          results: { select: { fetchedAt: true }, orderBy: { fetchedAt: 'desc' }, take: 1 },
        } } },
      }),
      this.prisma.investigationEntity.count({ where }),
    ]);
    return { ...sliceCursorPage(rows, take), total };
  }

  async detachEntity(investigationId: string, entityId: string, user: SessionUser) {
    const allowed = await this.accessControl.canAccessInvestigation(user, investigationId);
    if (!allowed) {
      throw new ForbiddenException('Access denied to this investigation');
    }

    await this.prisma.investigationEntity.deleteMany({
      where: { investigationId, entityId },
    });

    return { detached: true, investigationId, entityId };
  }

  async getTimeline(investigationId: string, user: SessionUser) {
    const allowed = await this.accessControl.canAccessInvestigation(user, investigationId);
    if (!allowed) {
      throw new ForbiddenException('Access denied to this investigation');
    }

    const [links, evidenceRows, alerts] = await Promise.all([
      this.prisma.investigationEntity.findMany({
        where: { investigationId },
        include: {
          entity: {
            include: {
              findings: { orderBy: { createdAt: 'desc' }, take: 50 },
            },
          },
          addedBy: { select: { displayName: true } },
        },
      }),
      this.prisma.evidence.findMany({
        where: { investigationId },
        include: { uploader: { select: { displayName: true } } },
      }),
      this.prisma.alert.findMany({
        where: { investigationId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    const events: Array<Record<string, unknown>> = [];

    for (const link of links) {
      events.push({
        id: `entity-${link.id}`,
        occurredAt: link.addedAt.toISOString(),
        kind: 'ENTITY_ADDED',
        title: `Added ${link.entity.kind}: ${link.entity.value}`,
        summary: link.notes ?? undefined,
        actor: link.addedBy ?? undefined,
        entityId: link.entity.id,
      });

      for (const finding of link.entity.findings) {
        events.push({
          id: `finding-${finding.id}`,
          occurredAt: finding.createdAt.toISOString(),
          kind: 'FINDING',
          title: finding.title,
          summary: finding.description,
          source: finding.source,
          entityId: link.entity.id,
          severity: finding.severity,
        });
      }
    }

    for (const ev of evidenceRows) {
      events.push({
        id: `evidence-${ev.id}`,
        occurredAt: ev.createdAt.toISOString(),
        kind: 'EVIDENCE_UPLOADED',
        title: `Evidence uploaded: ${ev.title}`,
        summary: ev.mimeType ? `${ev.mimeType} (${ev.sizeBytes ?? 0} bytes)` : undefined,
        actor: ev.uploader ?? undefined,
        evidenceId: ev.id,
      });
    }

    for (const alert of alerts) {
      events.push({
        id: `alert-${alert.id}`,
        occurredAt: alert.createdAt.toISOString(),
        kind: 'ALERT',
        title: alert.title,
        summary: alert.description,
        severity: alert.severity,
      });
    }

    events.sort((a, b) => String(b.occurredAt).localeCompare(String(a.occurredAt)));

    return { items: events, nextCursor: null, total: events.length };
  }

  async getCorrelations(investigationId: string, user: SessionUser) {
    const allowed = await this.accessControl.canAccessInvestigation(user, investigationId);
    if (!allowed) {
      throw new ForbiddenException('Access denied to this investigation');
    }

    const currentLinks = await this.prisma.investigationEntity.findMany({
      where: { investigationId },
      select: { entityId: true },
    });
    const entityIds = currentLinks.map((l) => l.entityId);
    if (entityIds.length === 0) return { correlations: {} };

    const otherLinks = await this.prisma.investigationEntity.findMany({
      where: {
        entityId: { in: entityIds },
        investigationId: { not: investigationId },
        investigation: this.accessControl.investigationAccessWhere(user),
      },
      include: {
        investigation: { select: { id: true, title: true } },
      },
    });

    const correlations: Record<string, Array<{ id: string; title: string }>> = {};
    for (const row of otherLinks) {
      if (!correlations[row.entityId]) correlations[row.entityId] = [];
      if (!correlations[row.entityId].some((c) => c.id === row.investigation.id)) {
        correlations[row.entityId].push({
          id: row.investigation.id,
          title: row.investigation.title,
        });
      }
    }
    return { correlations };
  }

  async runPivotPlaybook(investigationId: string, entityId: string, user: SessionUser) {
    const allowed = await this.accessControl.canAccessInvestigation(user, investigationId);
    if (!allowed) {
      throw new ForbiddenException('Access denied to this investigation');
    }

    const graph = await this.graphService.getState(investigationId, user);
    if (!graph.nodes.some((node) => node.id === entityId)) {
      throw new NotFoundException('Entity is not part of this investigation');
    }
    const neighbors = graph.edges
      .filter((edge) => edge.source === entityId || edge.target === entityId)
      .map((edge) => edge.source === entityId ? edge.target : edge.source)
      .filter((id) => id !== entityId)
      .sort();
    const targetIds = [...new Set([entityId, ...neighbors])].slice(0, 5);
    const entities = await this.prisma.entity.findMany({ where: { id: { in: targetIds } } });
    const results = await this.prisma.providerResult.findMany({
      where: { entityId: { in: targetIds }, fetchedAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
      orderBy: { fetchedAt: 'desc' },
      distinct: ['entityId', 'provider'],
      select: { entityId: true, provider: true, status: true, fetchedAt: true },
    });
    const queued: string[] = [];
    const jobs: Array<{ entityId: string; jobId: string }> = [];
    const failedEntityIds: string[] = [];
    for (const targetId of targetIds) {
      const entity = entities.find((candidate) => candidate.id === targetId);
      if (!entity) continue;
      const providers = this.providerRegistry.getProvidersForEntity(entity.kind).filter((provider) => {
        const recent = results.find((result) => result.entityId === targetId && result.provider === provider.meta.name);
        if (!recent) return true;
        const age = Date.now() - recent.fetchedAt.getTime();
        return age >= (recent.status === 'OK' || recent.status === 'NOT_FOUND' ? 24 * 60 * 60 * 1000 : 15 * 60 * 1000);
      }).map((provider) => provider.meta.name);
      if (!providers.length) continue;
      try {
        const job = await this.providersService.requestEnrichment(targetId, { providers }, user);
        if (!job.jobId) throw new Error('Enrichment job has no id');
        queued.push(targetId);
        jobs.push({ entityId: targetId, jobId: job.jobId });
      } catch {
        failedEntityIds.push(targetId);
      }
    }

    await this.prisma.activityLog.create({
      data: {
        actorId: user.id,
        action: 'investigation.pivot_playbook',
        targetType: 'Investigation',
        targetId: investigationId,
        metadata: { rootEntityId: entityId, queuedCount: queued.length, entityIds: queued },
      },
    });

    return { rootEntityId: entityId, queuedCount: queued.length, entityIds: queued, jobs, failedEntityIds, skippedCount: targetIds.length - queued.length - failedEntityIds.length };
  }
}
