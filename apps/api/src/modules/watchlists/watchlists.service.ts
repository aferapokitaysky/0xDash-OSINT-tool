import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Prisma,
  AlertSeverity,
  AlertStatus,
  WatchlistTriggerKind,
} from '@prisma/client';
import { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service';
import { AccessControlService } from '../../common/access-control.service';
import { EventsGateway } from '../events/events.gateway';
import { parseLimit, sliceCursorPage } from '../../common/pagination';
import { resolvePublicTarget } from '../providers/integrations/ssrf.util';
import { SessionUser, WsEvent, WsAlertCreatedPayload, Severity } from '@osint/types';

export const watchlistPatternSchema = z.object({
  kind: z.string().min(1).max(40).optional(),
  contains: z.string().min(1).max(256).optional(),
  minSeverity: z.enum(['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  minScore: z.number().min(0).max(10000).optional(),
  source: z.string().min(1).max(100).optional(),
  type: z.string().min(1).max(100).optional(),
  webhookUrl: z.string().url().max(2048).optional(),
  telegramBotToken: z.string().min(1).max(256).optional(),
  telegramChatId: z.string().min(1).max(128).optional(),
});

export type WatchlistPattern = z.infer<typeof watchlistPatternSchema>;

export const createWatchlistSchema = z.object({
  name: z.string().min(1).max(120),
  trigger: z.enum(['ENTITY_VALUE', 'PROVIDER_FINDING', 'RISK_SCORE']),
  pattern: watchlistPatternSchema,
  isActive: z.boolean().optional(),
});

export type CreateWatchlistDto = z.infer<typeof createWatchlistSchema>;

export const updateWatchlistSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  isActive: z.boolean().optional(),
  pattern: watchlistPatternSchema.optional(),
});

export type UpdateWatchlistDto = z.infer<typeof updateWatchlistSchema>;

export const updateAlertSchema = z.object({
  status: z.enum(['NEW', 'ACKED', 'RESOLVED', 'DISMISSED']),
});

export type UpdateAlertDto = z.infer<typeof updateAlertSchema>;

export interface EvaluateEntityOptions {
  investigationId?: string;
  newFindings?: Array<{
    severity: string;
    type: string;
    source: string;
    score: number;
    description: string;
  }>;
}

const SEVERITY_RANK: Record<string, number> = {
  INFO: 0,
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4,
};

const VALID_ALERT_STATUSES = new Set<string>(['NEW', 'ACKED', 'RESOLVED', 'DISMISSED']);
const VALID_ALERT_SEVERITIES = new Set<string>(['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
const DEDUP_WINDOW_MS = 30 * 60 * 1000;

function normalizeAlertSeverity(raw?: string): AlertSeverity {
  const upper = (raw ?? 'MEDIUM').toUpperCase();
  if (VALID_ALERT_SEVERITIES.has(upper)) {
    return upper as AlertSeverity;
  }
  return AlertSeverity.MEDIUM;
}

@Injectable()
export class WatchlistsService {
  private readonly logger = new Logger(WatchlistsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accessControl: AccessControlService,
    private readonly eventsGateway: EventsGateway,
    private readonly configService: ConfigService,
  ) {}

  private sanitizeWatchlist<T extends { pattern: unknown }>(row: T): T {
    if (!row.pattern || typeof row.pattern !== 'object' || Array.isArray(row.pattern)) {
      return row;
    }
    const raw = row.pattern as Record<string, unknown>;
    const { telegramBotToken, ...rest } = raw;
    const sanitized: Record<string, unknown> = {
      ...rest,
      ...(typeof telegramBotToken === 'string' && telegramBotToken.trim()
        ? { hasTelegramToken: true }
        : {}),
    };
    return { ...row, pattern: sanitized };
  }

  private async validateWebhookUrl(webhookUrl?: string) {
    if (!webhookUrl) return;
    let parsed: URL;
    try {
      parsed = new URL(webhookUrl);
    } catch {
      throw new BadRequestException('Invalid webhookUrl');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new BadRequestException('webhookUrl must use http or https');
    }
    const defaultPort = parsed.protocol === 'https:' ? 443 : 80;
    const hostPort = parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
    try {
      await resolvePublicTarget(hostPort, defaultPort);
    } catch (err) {
      throw new BadRequestException(`Unsafe webhookUrl: ${(err as Error).message}`);
    }
  }

  async listWatchlists(user: SessionUser) {
    const where: Prisma.WatchlistWhereInput =
      user.role === 'ADMIN' ? {} : { ownerId: user.id };

    const rows = await this.prisma.watchlist.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { alerts: true } },
      },
    });
    return rows.map((row) => this.sanitizeWatchlist(row));
  }

  async createWatchlist(dto: CreateWatchlistDto, user: SessionUser) {
    await this.validateWebhookUrl(dto.pattern.webhookUrl);
    const created = await this.prisma.watchlist.create({
      data: {
        ownerId: user.id,
        name: dto.name.trim(),
        trigger: dto.trigger as WatchlistTriggerKind,
        pattern: dto.pattern as Prisma.InputJsonValue,
        isActive: dto.isActive ?? true,
      },
      include: {
        _count: { select: { alerts: true } },
      },
    });
    return this.sanitizeWatchlist(created);
  }

  async updateWatchlist(id: string, dto: UpdateWatchlistDto, user: SessionUser) {
    const existing = await this.prisma.watchlist.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Watchlist not found');
    }
    if (user.role !== 'ADMIN' && existing.ownerId !== user.id) {
      throw new ForbiddenException('You do not have permission to update this watchlist');
    }

    let nextPattern = dto.pattern;
    if (nextPattern) {
      await this.validateWebhookUrl(nextPattern.webhookUrl);
      const prev =
        existing.pattern && typeof existing.pattern === 'object' && !Array.isArray(existing.pattern)
          ? (existing.pattern as Record<string, unknown>)
          : {};
      if (!nextPattern.telegramBotToken && typeof prev.telegramBotToken === 'string') {
        nextPattern = { ...nextPattern, telegramBotToken: prev.telegramBotToken };
      }
    }

    const updated = await this.prisma.watchlist.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        ...(nextPattern !== undefined
          ? { pattern: nextPattern as Prisma.InputJsonValue }
          : {}),
      },
      include: {
        _count: { select: { alerts: true } },
      },
    });
    return this.sanitizeWatchlist(updated);
  }

  async deleteWatchlist(id: string, user: SessionUser) {
    const existing = await this.prisma.watchlist.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Watchlist not found');
    }
    if (user.role !== 'ADMIN' && existing.ownerId !== user.id) {
      throw new ForbiddenException('You do not have permission to delete this watchlist');
    }

    await this.prisma.watchlist.delete({ where: { id } });
    return { deleted: true, id };
  }

  async listAlerts(
    user: SessionUser,
    filters: { status?: string; severity?: string; cursor?: string; limit?: string },
  ) {
    const where: Prisma.AlertWhereInput = {};

    if (user.role !== 'ADMIN') {
      where.OR = [
        { watchlist: { ownerId: user.id } },
        { assigneeId: user.id },
      ];
    }

    if (filters.status) {
      const upperStatus = filters.status.toUpperCase();
      if (!VALID_ALERT_STATUSES.has(upperStatus)) {
        throw new BadRequestException(`Invalid alert status: ${filters.status}`);
      }
      where.status = upperStatus as AlertStatus;
    }

    if (filters.severity) {
      const upperSeverity = filters.severity.toUpperCase();
      if (!VALID_ALERT_SEVERITIES.has(upperSeverity)) {
        throw new BadRequestException(`Invalid alert severity: ${filters.severity}`);
      }
      where.severity = upperSeverity as AlertSeverity;
    }

    const take = parseLimit(filters.limit);
    const [rows, total] = await Promise.all([
      this.prisma.alert.findMany({
        where,
        take: take + 1,
        ...(filters.cursor ? { cursor: { id: filters.cursor }, skip: 1 } : {}),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          watchlist: { select: { id: true, name: true, trigger: true } },
          investigation: { select: { id: true, title: true } },
        },
      }),
      this.prisma.alert.count({ where }),
    ]);

    const { items, nextCursor } = sliceCursorPage(rows, take);
    return { items, nextCursor, total };
  }

  async updateAlert(id: string, dto: UpdateAlertDto, user: SessionUser) {
    const alert = await this.prisma.alert.findUnique({
      where: { id },
      include: {
        watchlist: { select: { ownerId: true } },
        investigation: { select: { ownerId: true } },
      },
    });
    if (!alert) {
      throw new NotFoundException('Alert not found');
    }

    const hasAccess =
      user.role === 'ADMIN' ||
      alert.watchlist?.ownerId === user.id ||
      alert.investigation?.ownerId === user.id ||
      alert.assigneeId === user.id ||
      (alert.investigationId
        ? await this.accessControl.canAccessInvestigation(user, alert.investigationId)
        : false);

    if (!hasAccess) {
      throw new ForbiddenException('You do not have permission to update this alert');
    }

    const now = new Date();
    const nextStatus = dto.status as AlertStatus;
    const data: Prisma.AlertUpdateInput = { status: nextStatus };

    if (nextStatus === AlertStatus.ACKED) {
      data.ackedAt = alert.ackedAt ?? now;
    } else if (nextStatus === AlertStatus.RESOLVED) {
      data.ackedAt = alert.ackedAt ?? now;
      data.resolvedAt = now;
    } else if (nextStatus === AlertStatus.DISMISSED) {
      data.resolvedAt = now;
    } else if (nextStatus === AlertStatus.NEW) {
      data.ackedAt = null;
      data.resolvedAt = null;
    }

    return this.prisma.alert.update({
      where: { id },
      data,
      include: {
        watchlist: { select: { id: true, name: true, trigger: true } },
        investigation: { select: { id: true, title: true } },
      },
    });
  }

  async evaluateForEntity(entityId: string, opts?: EvaluateEntityOptions) {
    const entity = await this.prisma.entity.findUnique({
      where: { id: entityId },
      include: {
        findings: {
          select: {
            severity: true,
            type: true,
            source: true,
            score: true,
            description: true,
          },
        },
        investigations: {
          select: {
            investigationId: true,
            investigation: { select: { ownerId: true } },
          },
        },
      },
    });

    if (!entity) {
      return [];
    }

    const accessibleOwnerIds = new Set<string>();
    if (entity.investigations.length === 0) {
      accessibleOwnerIds.add(entity.createdById);
    } else {
      for (const link of entity.investigations) {
        accessibleOwnerIds.add(link.investigation.ownerId);
      }
    }

    const watchlists = await this.prisma.watchlist.findMany({
      where: {
        isActive: true,
        OR: [
          { ownerId: { in: Array.from(accessibleOwnerIds) } },
          { owner: { role: 'ADMIN' } },
        ],
      },
    });

    if (watchlists.length === 0) {
      return [];
    }

    const findingsForScore =
      entity.findings.length > 0 ? entity.findings : (opts?.newFindings ?? []);
    const totalRiskScore = findingsForScore.reduce(
      (sum, f) => sum + (Number.isFinite(f.score) ? f.score : 0),
      0,
    );
    const candidateFindings =
      opts?.newFindings && opts.newFindings.length > 0
        ? opts.newFindings
        : entity.findings;

    const dedupCutoff = new Date(Date.now() - DEDUP_WINDOW_MS);

    const createdAlerts = [];

    for (const wl of watchlists) {
      const ownerLinks = entity.investigations.filter(
        (link) => link.investigation.ownerId === wl.ownerId,
      );
      const effectiveInvestigationId =
        (opts?.investigationId &&
        ownerLinks.some((link) => link.investigationId === opts.investigationId)
          ? opts.investigationId
          : ownerLinks[0]?.investigationId) ?? null;

      const pattern = (
        wl.pattern && typeof wl.pattern === 'object' ? wl.pattern : {}
      ) as WatchlistPattern;

      const match = this.evaluateTrigger(
        wl.name,
        wl.trigger,
        pattern,
        entity,
        totalRiskScore,
        candidateFindings,
      );
      if (!match) continue;

      const duplicate = await this.prisma.alert.findFirst({
        where: {
          watchlistId: wl.id,
          title: match.title,
          createdAt: { gte: dedupCutoff },
        },
        select: { id: true },
      });
      if (duplicate) continue;

      const alert = await this.prisma.alert.create({
        data: {
          watchlistId: wl.id,
          investigationId: effectiveInvestigationId,
          assigneeId: wl.ownerId,
          title: match.title,
          description: match.description,
          severity: match.severity,
          status: AlertStatus.NEW,
          payload: {
            entityId: entity.id,
            entityKind: entity.kind,
            entityValue: entity.value,
            watchlistId: wl.id,
            watchlistName: wl.name,
            trigger: wl.trigger,
            riskScore: totalRiskScore,
          } as Prisma.InputJsonValue,
        },
      });

      createdAlerts.push(alert);

      this.emitAlertCreated(alert, wl.ownerId);

      if (typeof pattern.webhookUrl === 'string' && pattern.webhookUrl.trim()) {
        void this.dispatchWebhook(pattern.webhookUrl.trim(), alert, {
          id: entity.id,
          kind: entity.kind,
          value: entity.value,
        });
      }

      const botToken =
        (typeof pattern.telegramBotToken === 'string' &&
          pattern.telegramBotToken.trim()) ||
        this.configService.get<string>('TELEGRAM_BOT_TOKEN');
      const chatId =
        (typeof pattern.telegramChatId === 'string' &&
          pattern.telegramChatId.trim()) ||
        this.configService.get<string>('TELEGRAM_CHAT_ID');

      if (botToken && chatId) {
        void this.dispatchTelegram(botToken, chatId, alert);
      }
    }

    return createdAlerts;
  }

  private evaluateTrigger(
    watchlistName: string,
    trigger: WatchlistTriggerKind,
    pattern: WatchlistPattern,
    entity: { id: string; kind: string; value: string },
    totalRiskScore: number,
    findings: Array<{
      severity: string;
      type: string;
      source: string;
      score: number;
      description: string;
    }>,
  ): { title: string; description: string; severity: AlertSeverity } | null {
    if (trigger === WatchlistTriggerKind.ENTITY_VALUE) {
      const hasKind = typeof pattern.kind === 'string' && pattern.kind.trim().length > 0;
      const hasContains =
        typeof pattern.contains === 'string' && pattern.contains.trim().length > 0;

      if (!hasKind && !hasContains) return null;
      if (hasKind && pattern.kind!.trim().toUpperCase() !== entity.kind) return null;
      if (
        hasContains &&
        !entity.value.toLowerCase().includes(pattern.contains!.trim().toLowerCase())
      ) {
        return null;
      }

      return {
        severity: normalizeAlertSeverity(pattern.minSeverity ?? 'MEDIUM'),
        title: `Watchlist "${watchlistName}": ${entity.kind} matched ${entity.value}`,
        description: `Entity ${entity.value} (${entity.kind}) matched watchlist rule "${watchlistName}".`,
      };
    }

    if (trigger === WatchlistTriggerKind.PROVIDER_FINDING) {
      if (findings.length === 0) return null;
      const minRank =
        SEVERITY_RANK[String(pattern.minSeverity ?? 'MEDIUM').toUpperCase()] ?? 2;
      const sourceFilter =
        typeof pattern.source === 'string' && pattern.source.trim()
          ? pattern.source.trim().toLowerCase()
          : null;
      const typeFilter =
        typeof pattern.type === 'string' && pattern.type.trim()
          ? pattern.type.trim().toLowerCase()
          : null;

      const matched = findings.filter((f) => {
        const rank = SEVERITY_RANK[String(f.severity).toUpperCase()] ?? 0;
        if (rank < minRank) return false;
        if (sourceFilter && f.source.toLowerCase() !== sourceFilter) return false;
        if (typeFilter && !f.type.toLowerCase().includes(typeFilter)) return false;
        return true;
      });

      if (matched.length === 0) return null;

      matched.sort(
        (a, b) =>
          (SEVERITY_RANK[String(b.severity).toUpperCase()] ?? 0) -
          (SEVERITY_RANK[String(a.severity).toUpperCase()] ?? 0),
      );
      const top = matched[0];

      return {
        severity: normalizeAlertSeverity(top.severity),
        title: `Watchlist "${watchlistName}": ${top.severity} finding on ${entity.value}`,
        description: `${matched.length} finding(s) matched on ${entity.value} (${entity.kind}): [${top.source}/${top.type}] ${top.description}`,
      };
    }

    if (trigger === WatchlistTriggerKind.RISK_SCORE) {
      const minScore = Number(pattern.minScore ?? 5);
      if (!Number.isFinite(minScore) || totalRiskScore < minScore) return null;

      const severity =
        totalRiskScore >= 20
          ? AlertSeverity.CRITICAL
          : totalRiskScore >= 10
            ? AlertSeverity.HIGH
            : AlertSeverity.MEDIUM;

      return {
        severity,
        title: `Watchlist "${watchlistName}": Risk score ${totalRiskScore.toFixed(1)} on ${entity.value}`,
        description: `Entity ${entity.value} (${entity.kind}) reached risk score ${totalRiskScore.toFixed(1)} (threshold: ${minScore}).`,
      };
    }

    return null;
  }

  private emitAlertCreated(
    alert: {
      id: string;
      investigationId: string | null;
      severity: AlertSeverity;
      title: string;
    },
    ownerId: string,
  ) {
    try {
      const server = this.eventsGateway?.server;
      if (!server) return;

      const payload: WsAlertCreatedPayload = {
        alertId: alert.id,
        investigationId: alert.investigationId,
        severity: alert.severity as Severity,
        title: alert.title,
      };

      if (alert.investigationId) {
        this.eventsGateway.emitToRoom(
          `investigation:${alert.investigationId}`,
          WsEvent.AlertCreated,
          payload,
        );
      }

      // Emit to any connected sockets belonging to the watchlist owner or ADMIN
      const socketsMap = (server as unknown as { sockets?: Map<string, { data?: { user?: SessionUser }; emit: (ev: string, data: unknown) => void }> }).sockets;
      if (socketsMap && typeof socketsMap.forEach === 'function') {
        socketsMap.forEach((socket) => {
          const socketUser = socket.data?.user;
          if (socketUser && (socketUser.id === ownerId || socketUser.role === 'ADMIN')) {
            socket.emit(WsEvent.AlertCreated, payload);
          }
        });
      }
    } catch (err) {
      this.logger.warn(`Failed to emit AlertCreated WS event: ${(err as Error).message}`);
    }
  }

  private async dispatchWebhook(
    webhookUrl: string,
    alert: {
      id: string;
      watchlistId: string | null;
      investigationId: string | null;
      title: string;
      description: string;
      severity: AlertSeverity;
      status: AlertStatus;
      createdAt: Date;
    },
    entity: { id: string; kind: string; value: string },
  ) {
    try {
      const parsed = new URL(webhookUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        this.logger.warn(`Blocked webhook with unsupported protocol: ${parsed.protocol}`);
        return;
      }

      const defaultPort = parsed.protocol === 'https:' ? 443 : 80;
      const hostPort = parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
      await resolvePublicTarget(hostPort, defaultPort);

      const res = await fetch(webhookUrl, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': '0xDash-AlertWebhook/1.0',
        },
        body: JSON.stringify({
          event: WsEvent.AlertCreated,
          alert,
          entity,
        }),
        signal: AbortSignal.timeout(5000),
      });

      if (!res.ok) {
        this.logger.warn(`Webhook ${parsed.hostname} returned HTTP ${res.status}`);
      }
    } catch (err) {
      this.logger.warn(`Webhook dispatch failed: ${(err as Error).message}`);
    }
  }

  private async dispatchTelegram(
    botToken: string,
    chatId: string,
    alert: { severity: AlertSeverity; title: string; description: string },
  ) {
    try {
      const url = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
      const text = `[0xDash ${alert.severity}] ${alert.title}\n${alert.description}`;

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
        }),
        signal: AbortSignal.timeout(5000),
      });

      if (!res.ok) {
        this.logger.warn(`Telegram alert dispatch returned HTTP ${res.status}`);
      }
    } catch (err) {
      this.logger.warn(`Telegram dispatch failed: ${(err as Error).message}`);
    }
  }
}
