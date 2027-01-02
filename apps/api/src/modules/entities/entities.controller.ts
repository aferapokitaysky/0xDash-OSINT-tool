import { Controller, Get, Post, Patch, Delete, Body, Param, UseGuards, Req, Query, UsePipes } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { EntitiesService } from './entities.service';
import { ProvidersService } from '../providers/providers.service';
import { AuthGuard } from '@nestjs/passport';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { EntityKind, Role, enrichmentRequestSchema, EnrichmentRequestDto } from '@osint/types';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { Request } from 'express';
import { z } from 'zod';

const updateEntitySchema = z.object({
  value: z.string().trim().min(1).max(512).optional(),
  kind: z.nativeEnum(EntityKind).optional(),
  notes: z.string().max(4000).nullable().optional(),
  investigationId: z.string().min(1).max(80).optional(),
});

@ApiTags('Entities')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Controller('entities')
export class EntitiesController {
  constructor(
    private readonly entitiesService: EntitiesService,
    private readonly providersService: ProvidersService,
  ) {}

  @Get()
  @Roles(Role.ADMIN, Role.ANALYST, Role.VIEWER)
  @ApiOperation({ summary: 'List entities (cross-case registry, or scoped via ?investigationId=&q=&kind=)' })
  findAll(
    @Req() req: Request,
    @Query('investigationId') investigationId?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
    @Query('q') q?: string,
    @Query('kind') kind?: string,
  ) {
    if (cursor !== undefined || limit !== undefined || q !== undefined || kind !== undefined) {
      return this.entitiesService.findPage(req.user as any, investigationId, cursor, limit, q, kind);
    }
    return this.entitiesService.findAll(req.user as any, investigationId);
  }

  @Get(':id')
  @Roles(Role.ADMIN, Role.ANALYST, Role.VIEWER)
  @ApiOperation({ summary: 'Get entity dossier: findings, provider results, relations' })
  findOne(@Param('id') id: string, @Req() req: Request) {
    return this.entitiesService.findOne(id, req.user as any);
  }

  @Patch(':id')
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({ summary: 'Update entity value, kind, and/or case-scoped notes' })
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateEntitySchema)) body: z.infer<typeof updateEntitySchema>,
    @Req() req: Request,
  ) {
    return this.entitiesService.update(id, body, req.user as any);
  }

  @Delete('orphans')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Prune orphaned entities unreachable from any active investigation' })
  purgeOrphans(@Req() req: Request) {
    return this.entitiesService.purgeOrphans(req.user as any);
  }

  @Delete(':id')
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({ summary: 'Delete an entity from the registry (if permitted)' })
  remove(@Param('id') id: string, @Req() req: Request) {
    return this.entitiesService.remove(id, req.user as any);
  }

  @Post(':id/enrichments')
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({ summary: 'Run enrichment for this entity across matching providers' })
  @UsePipes(new ZodValidationPipe(enrichmentRequestSchema))
  requestEnrichment(
    @Param('id') id: string,
    @Body() dto: EnrichmentRequestDto,
    @Req() req: Request,
  ) {
    return this.providersService.requestEnrichment(id, dto, req.user as any);
  }
}
