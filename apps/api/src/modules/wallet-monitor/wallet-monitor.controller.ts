import { Body, Controller, Delete, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Request } from 'express';
import { Role, SessionUser } from '@osint/types';
import { z } from 'zod';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { WalletMonitorService } from './wallet-monitor.service';

@Controller('investigations/:investigationId/wallet-monitors')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class WalletMonitorController {
  constructor(private readonly monitors: WalletMonitorService) {}

  @Post()
  @Roles(Role.ADMIN, Role.ANALYST)
  start(@Param('investigationId') investigationId: string, @Body(new ZodValidationPipe(z.object({ entityId: z.string().min(1).max(80), chain: z.string().min(1).max(12) }))) body: { entityId: string; chain: string }, @Req() req: Request) {
    return this.monitors.start(investigationId, body.entityId, body.chain, req.user as SessionUser);
  }

  @Get()
  @Roles(Role.ADMIN, Role.ANALYST, Role.VIEWER)
  list(@Param('investigationId') investigationId: string, @Query('entityId') entityId: string | undefined, @Req() req: Request) {
    return this.monitors.get(investigationId, entityId, req.user as SessionUser);
  }

  @Get(':monitorId/transfers')
  @Roles(Role.ADMIN, Role.ANALYST, Role.VIEWER)
  history(@Param('investigationId') investigationId: string, @Param('monitorId') monitorId: string, @Query('cursor') cursor: string | undefined, @Req() req: Request) {
    return this.monitors.history(investigationId, monitorId, req.user as SessionUser, cursor);
  }

  @Get(':monitorId/transfers/:transferId/price')
  @Roles(Role.ADMIN, Role.ANALYST, Role.VIEWER)
  price(@Param('investigationId') investigationId: string, @Param('monitorId') monitorId: string, @Param('transferId') transferId: string, @Req() req: Request) {
    return this.monitors.price(investigationId, monitorId, transferId, req.user as SessionUser);
  }

  @Get(':monitorId/utxos')
  @Roles(Role.ADMIN, Role.ANALYST, Role.VIEWER)
  utxos(@Param('investigationId') investigationId: string, @Param('monitorId') monitorId: string, @Req() req: Request) {
    return this.monitors.utxos(investigationId, monitorId, req.user as SessionUser);
  }

  @Post(':monitorId/transfers/:transferId/graph')
  @Roles(Role.ADMIN, Role.ANALYST)
  addTransactionToGraph(@Param('investigationId') investigationId: string, @Param('monitorId') monitorId: string, @Param('transferId') transferId: string, @Req() req: Request) {
    return this.monitors.addTransactionToGraph(investigationId, monitorId, transferId, req.user as SessionUser);
  }

  @Delete(':monitorId')
  @Roles(Role.ADMIN, Role.ANALYST)
  stop(@Param('investigationId') investigationId: string, @Param('monitorId') monitorId: string, @Req() req: Request) {
    return this.monitors.stop(investigationId, monitorId, req.user as SessionUser);
  }

  @Post(':monitorId/rescan')
  @Roles(Role.ADMIN, Role.ANALYST)
  rescan(@Param('investigationId') investigationId: string, @Param('monitorId') monitorId: string, @Req() req: Request) {
    return this.monitors.rescan(investigationId, monitorId, req.user as SessionUser);
  }
}
