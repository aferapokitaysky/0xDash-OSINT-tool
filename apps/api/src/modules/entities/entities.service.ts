import { parseLimit, sliceCursorPage } from '../../common/pagination';
import { normalizeEntityValue } from '../../common/normalize-entity';
import { Injectable, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AccessControlService } from '../../common/access-control.service';
import { EntityKind, SessionUser } from '@osint/types';

@Injectable()
export class EntitiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accessControl: AccessControlService,
  ) {}

  // No investigationId filter: the cross-case registry view, scoped to
  // whatever the caller may access. With one: the entities attached to that
  // specific investigation (case-specific notes/tags included).
  async findAll(user: SessionUser, investigationId?: string) {
    if (investigationId) {
      const allowed = await this.accessControl.canAccessInvestigation(user, investigationId);
      if (!allowed) {
        throw new ForbiddenException('Access denied to this investigation');
      }

      const links = await this.prisma.investigationEntity.findMany({
        where: { investigationId },
        orderBy: { addedAt: 'desc' },
        include: {
          entity: { include: { createdBy: { select: { displayName: true } } } },
        },
      });
      return links.map(({ entity, ...link }) => ({
        ...entity,
        investigationLink: {
          notes: link.notes,
          tags: link.tags,
          status: link.status,
          addedAt: link.addedAt,
        },
      }));
    }

    return this.prisma.entity.findMany({
      where: this.accessControl.entityAccessWhere(user),
      orderBy: { createdAt: 'desc' },
      include: {
        createdBy: { select: { displayName: true } },
      },
    });
  }

  async findPage(
    user: SessionUser,
    investigationId?: string,
    cursor?: string,
    limit?: string,
    q?: string,
    kind?: string,
  ) {
    const take = parseLimit(limit);
    const cleanQ = q?.trim().slice(0, 200);
    const validKind = kind && Object.values(EntityKind).includes(kind as EntityKind) ? (kind as EntityKind) : undefined;
    const entityFilter: Prisma.EntityWhereInput = {
      ...(validKind ? { kind: validKind } : {}),
      ...(cleanQ
        ? { normalized: { contains: cleanQ.toLowerCase(), mode: 'insensitive' } }
        : {}),
    };

    if (investigationId) {
      if (!(await this.accessControl.canAccessInvestigation(user, investigationId))) {
        throw new ForbiddenException('Access denied to this investigation');
      }
      const where: Prisma.InvestigationEntityWhereInput = {
        investigationId,
        ...(validKind || cleanQ ? { entity: entityFilter } : {}),
      };
      const [rows, total] = await Promise.all([
        this.prisma.investigationEntity.findMany({
          where, orderBy: [{ addedAt: 'desc' }, { id: 'desc' }], take: take + 1,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
          include: { entity: { include: { createdBy: { select: { displayName: true } } } } },
        }),
        this.prisma.investigationEntity.count({ where }),
      ]);
      const page = sliceCursorPage(rows, take);
      return { ...page, total, items: page.items.map(({ entity, ...link }) => ({
        ...entity, investigationLink: { notes: link.notes, tags: link.tags, status: link.status, addedAt: link.addedAt },
      })) };
    }
    const baseWhere = this.accessControl.entityAccessWhere(user);
    const where: Prisma.EntityWhereInput =
      validKind || cleanQ ? { AND: [baseWhere, entityFilter] } : baseWhere;
    const [rows, total] = await Promise.all([
      this.prisma.entity.findMany({
        where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: take + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        include: { createdBy: { select: { displayName: true } } },
      }),
      this.prisma.entity.count({ where }),
    ]);
    return { ...sliceCursorPage(rows, take), total };
  }

  async findOne(id: string, user: SessionUser) {
    const accessibleEntity = this.accessControl.entityAccessWhere(user);
    const accessibleInvestigation = this.accessControl.investigationAccessWhere(user);
    const entity = await this.prisma.entity.findUnique({
      where: { id },
      include: {
        results: {
          orderBy: { fetchedAt: 'desc' },
        },
        findings: true,
        outRelations: {
          where: { to: accessibleEntity },
          include: { to: true },
        },
        inRelations: {
          where: { from: accessibleEntity },
          include: { from: true },
        },
        investigations: {
          where: { investigation: accessibleInvestigation },
          include: { investigation: { select: { id: true, title: true, status: true } } },
        },
      },
    });

    if (!entity) {
      throw new NotFoundException(`Entity ${id} not found`);
    }

    const allowed = await this.accessControl.canAccessEntity(user, id);
    if (!allowed) {
      throw new ForbiddenException('Access denied to this entity');
    }

    return entity;
  }

  async update(
    id: string,
    dto: { value?: string; kind?: EntityKind; notes?: string | null; investigationId?: string },
    user: SessionUser,
  ) {
    const existing = await this.prisma.entity.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Entity ${id} not found`);
    }
    const allowed = await this.accessControl.canAccessEntity(user, id);
    if (!allowed) {
      throw new ForbiddenException('Access denied to this entity');
    }

    if (dto.notes !== undefined && dto.investigationId && !(await this.accessControl.canAccessInvestigation(user, dto.investigationId))) {
      throw new ForbiddenException('Access denied to this investigation');
    }

    const nextValue = dto.value !== undefined ? dto.value.trim() : existing.value;
    const nextKind = dto.kind ?? (existing.kind as EntityKind);
    const nextNormalized = normalizeEntityValue(nextKind, nextValue);

    let updated = existing;
    if (nextValue !== existing.value || nextKind !== existing.kind) {
      if (user.role !== 'ADMIN') {
        const otherCases = await this.prisma.investigationEntity.count({
          where: { entityId: id, investigation: { ownerId: { not: user.id } } },
        });
        if (otherCases > 0) {
          throw new ForbiddenException('Cannot change an entity used by another investigation');
        }
      }
      try {
        updated = await this.prisma.entity.update({
          where: { id },
          data: {
            value: nextValue,
            kind: nextKind as any,
            normalized: nextNormalized,
          },
        });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          throw new ConflictException('Объект с таким типом и значением уже существует');
        }
        throw err;
      }
    }

    if (dto.notes !== undefined && dto.investigationId) {
      await this.prisma.investigationEntity.upsert({
        where: { investigationId_entityId: { investigationId: dto.investigationId, entityId: id } },
        create: {
          investigationId: dto.investigationId,
          entityId: id,
          addedById: user.id,
          notes: dto.notes ?? null,
        },
        update: { notes: dto.notes ?? null },
      });
    }

    return updated;
  }

  async remove(id: string, user: SessionUser) {
    const allowed = await this.accessControl.canAccessEntity(user, id);
    if (!allowed) {
      throw new ForbiddenException('Access denied to this entity');
    }
    const existing = await this.prisma.entity.findUnique({ where: { id }, select: { id: true } });
    if (!existing) {
      throw new NotFoundException(`Entity ${id} not found`);
    }
    if (user.role !== 'ADMIN') {
      const otherCases = await this.prisma.investigationEntity.count({
        where: { entityId: id, investigation: { ownerId: { not: user.id } } },
      });
      if (otherCases > 0) {
        throw new ForbiddenException('Cannot delete an entity used by another investigation');
      }
    }
    await this.prisma.entity.delete({ where: { id } });
    return { deleted: true, id };
  }

  async purgeOrphans(user: SessionUser) {
    if (user.role !== 'ADMIN') {
      throw new ForbiddenException('Admin role required');
    }
    const deleted = await this.prisma.$queryRaw<Array<{ id: string }>>`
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
    return { deleted: deleted.length };
  }
}
