import { Controller, Get, Post, Patch, Delete, Body, Param, UseGuards, Req, Query, UsePipes } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { InvestigationsService } from './investigations.service';
import { GraphService } from './graph.service';
import { GraphCorrelatorService } from './graph-correlator.service';
import { CryptoTraceService, CryptoTraceOptions } from './crypto-trace.service';
import { SearchService } from '../search/search.service';
import { z } from 'zod';
import { AuthGuard } from '@nestjs/passport';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  Role,
  attachEntitySchema,
  AttachEntityDto,
  createInvestigationSchema,
  CreateInvestigationDto,
} from '@osint/types';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { Request } from 'express';

const updateInvestigationSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(5000).optional(),
  tags: z.array(z.string().trim().min(1).max(64)).max(50).optional(),
  status: z.enum(['OPEN', 'IN_PROGRESS', 'CLOSED', 'ARCHIVED']).optional(),
});

@ApiTags('Investigations')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Controller('investigations')
export class InvestigationsController {
  constructor(
    private readonly investigationsService: InvestigationsService,
    private readonly graphService: GraphService,
    private readonly graphCorrelatorService: GraphCorrelatorService,
    private readonly cryptoTraceService: CryptoTraceService,
    private readonly searchService: SearchService,
  ) {}

  @Get(':id/graph/computed')
  @Roles(Role.ANALYST, Role.ADMIN, Role.VIEWER)
  @ApiOperation({ summary: 'Get accessible entity relations around an investigation' })
  computedGraph(@Param('id') id: string, @Req() req: Request,
    @Query('depth') depth?: string, @Query('minConfidence') minConfidence?: string) {
    return this.graphService.getGraphData(id, req.user as any, depth, minConfidence);
  }

  @Get(':id/graph')
  @Roles(Role.ANALYST, Role.ADMIN, Role.VIEWER)
  @ApiOperation({ summary: 'Get investigation graph state' })
  getGraph(@Param('id') id: string, @Req() req: Request) {
    return this.graphService.getState(id, req.user as any);
  }

  @Post(':id/graph')
  @Roles(Role.ANALYST, Role.ADMIN)
  @ApiOperation({ summary: 'Save investigation graph state' })
  async saveGraph(@Param('id') id: string, @Body() data: any, @Req() req: Request) {
    const saved = await this.graphService.saveState(id, data, req.user as any);
    void this.searchService.indexInvestigation(id).catch(() => {});
    return saved;
  }

  @Post()
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({ summary: 'Create a new investigation workspace' })
  @UsePipes(new ZodValidationPipe(createInvestigationSchema))
  create(@Body() createInvestigationDto: CreateInvestigationDto, @Req() req: Request) {
    return this.investigationsService.create(createInvestigationDto, req.user as any);
  }

  @Get()
  @Roles(Role.ADMIN, Role.ANALYST, Role.VIEWER)
  @ApiOperation({ summary: 'List investigations' })
  findAll(@Req() req: Request, @Query('cursor') cursor?: string, @Query('limit') limit?: string) {
    if (cursor !== undefined || limit !== undefined) {
      return this.investigationsService.findPage(req.user as any, cursor, limit);
    }
    return this.investigationsService.findAll(req.user as any);
  }

  @Get(':id')
  @Roles(Role.ADMIN, Role.ANALYST, Role.VIEWER)
  @ApiOperation({ summary: 'Get investigation details' })
  findOne(@Param('id') id: string, @Req() req: Request) {
    return this.investigationsService.findOne(id, req.user as any);
  }

  @Patch(':id')
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({ summary: 'Update investigation title, description, tags, or status' })
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateInvestigationSchema))
    body: { title?: string; description?: string; tags?: string[]; status?: string },
    @Req() req: Request,
  ) {
    return this.investigationsService.update(id, body, req.user as any);
  }

  @Delete(':id')
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({ summary: 'Delete an investigation' })
  remove(@Param('id') id: string, @Req() req: Request) {
    return this.investigationsService.remove(id, req.user as any);
  }

  @Post(':id/entities')
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({ summary: 'Normalize/create and attach an entity to this investigation' })
  @UsePipes(new ZodValidationPipe(attachEntitySchema))
  attachEntity(
    @Param('id') id: string,
    @Body() dto: AttachEntityDto,
    @Req() req: Request,
  ) {
    return this.investigationsService.attachEntity(id, dto, req.user as any);
  }

  @Get(':id/entities')
  @Roles(Role.ADMIN, Role.ANALYST, Role.VIEWER)
  @ApiOperation({ summary: 'List entities attached to this investigation' })
  listEntities(@Param('id') id: string, @Req() req: Request, @Query('cursor') cursor?: string, @Query('limit') limit?: string) {
    if (cursor !== undefined || limit !== undefined) {
      return this.investigationsService.entityPage(id, req.user as any, cursor, limit);
    }
    return this.investigationsService.listEntities(id, req.user as any);
  }

  @Delete(':id/entities/:entityId')
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({ summary: 'Detach an entity from this investigation' })
  detachEntity(@Param('id') id: string, @Param('entityId') entityId: string, @Req() req: Request) {
    return this.investigationsService.detachEntity(id, entityId, req.user as any);
  }

  @Get(':id/timeline')
  @Roles(Role.ADMIN, Role.ANALYST, Role.VIEWER)
  @ApiOperation({ summary: 'Get chronological timeline of events for this investigation' })
  getTimeline(@Param('id') id: string, @Req() req: Request) {
    return this.investigationsService.getTimeline(id, req.user as any);
  }

  @Get(':id/correlations')
  @Roles(Role.ADMIN, Role.ANALYST, Role.VIEWER)
  @ApiOperation({ summary: 'Find cross-case entity correlations with other accessible investigations' })
  getCorrelations(@Param('id') id: string, @Req() req: Request) {
    return this.investigationsService.getCorrelations(id, req.user as any);
  }

  @Post(':id/correlate-hidden')
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({ summary: 'Automatically discover hidden inferred_link connections (trackers, favicon, SSL, ASN, PGP, NS)' })
  correlateHidden(@Param('id') id: string, @Req() req: Request) {
    return this.graphCorrelatorService.correlateHiddenLinks(id, req.user as any);
  }

  @Post(':id/cleanup')
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({ summary: 'Preview (dryRun) or execute smart cleanup of duplicate/failed results, ghost keys, and orphaned entities' })
  cleanupBoard(
    @Param('id') id: string,
    @Body()
    body:
      | {
          dryRun?: boolean;
          deduplicateResults?: boolean;
          removeFailedResults?: boolean;
          pruneGraphGhosts?: boolean;
          pruneOrphans?: boolean;
        }
      | undefined,
    @Req() req: Request,
  ) {
    return this.graphService.cleanupBoard(id, req.user as any, body);
  }

  @Post(':id/pivot/:entityId')
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({ summary: 'Run deep Pivot Playbook across an entity and its linked neighbors (capped)' })
  runPivotPlaybook(
    @Param('id') id: string,
    @Param('entityId') entityId: string,
    @Req() req: Request,
  ) {
    return this.investigationsService.runPivotPlaybook(id, entityId, req.user as any);
  }

  @Post(':id/crypto/trace')
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({ summary: 'Trace multi-chain crypto transfers (1-3 hops) and add counterparties & flow edges to the board' })
  traceCryptoWallet(
    @Param('id') id: string,
    @Body(
      new ZodValidationPipe(
        z.object({
          entityId: z.string().min(1).max(80),
          chain: z
            .enum(['auto', 'ETH', 'BNB', 'POL', 'ARB', 'OP', 'BASE', 'AVAX', 'BTC', 'TRX', 'SOL', 'TON'])
            .optional(),
          direction: z.enum(['both', 'out', 'in']).optional(),
          depth: z.number().int().min(1).max(3).optional(),
          limit: z.number().int().min(1).max(25).optional(),
          minAmount: z.number().min(0).optional(),
          stopOnKnownExchanges: z.boolean().optional(),
        }),
      ),
    )
    dto: CryptoTraceOptions,
    @Req() req: Request,
  ) {
    return this.cryptoTraceService.traceWallet(id, dto, req.user as any);
  }
}
