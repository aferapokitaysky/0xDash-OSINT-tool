import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  UsePipes,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AuthGuard } from '@nestjs/passport';
import { Request } from 'express';
import { Role, SessionUser } from '@osint/types';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import {
  WatchlistsService,
  createWatchlistSchema,
  CreateWatchlistDto,
  updateWatchlistSchema,
  UpdateWatchlistDto,
  updateAlertSchema,
  UpdateAlertDto,
} from './watchlists.service';

@ApiTags('Watchlists & Alerts')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Controller()
export class WatchlistsController {
  constructor(private readonly watchlistsService: WatchlistsService) {}

  @Get('watchlists')
  @Roles(Role.ADMIN, Role.ANALYST, Role.VIEWER)
  @ApiOperation({ summary: 'List watchlists with alert counts' })
  listWatchlists(@Req() req: Request) {
    return this.watchlistsService.listWatchlists(req.user as SessionUser);
  }

  @Post('watchlists')
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({ summary: 'Create a watchlist rule' })
  @UsePipes(new ZodValidationPipe(createWatchlistSchema))
  createWatchlist(@Body() dto: CreateWatchlistDto, @Req() req: Request) {
    return this.watchlistsService.createWatchlist(dto, req.user as SessionUser);
  }

  @Patch('watchlists/:id')
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({ summary: 'Update a watchlist rule' })
  @UsePipes(new ZodValidationPipe(updateWatchlistSchema))
  updateWatchlist(
    @Param('id') id: string,
    @Body() dto: UpdateWatchlistDto,
    @Req() req: Request,
  ) {
    return this.watchlistsService.updateWatchlist(id, dto, req.user as SessionUser);
  }

  @Delete('watchlists/:id')
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({ summary: 'Delete a watchlist rule' })
  deleteWatchlist(@Param('id') id: string, @Req() req: Request) {
    return this.watchlistsService.deleteWatchlist(id, req.user as SessionUser);
  }

  @Get('alerts')
  @Roles(Role.ADMIN, Role.ANALYST, Role.VIEWER)
  @ApiOperation({ summary: 'List alerts with optional status/severity filters and cursor pagination' })
  listAlerts(
    @Req() req: Request,
    @Query('status') status?: string,
    @Query('severity') severity?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.watchlistsService.listAlerts(req.user as SessionUser, {
      status,
      severity,
      cursor,
      limit,
    });
  }

  @Patch('alerts/:id')
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({ summary: 'Update alert status (NEW, ACKED, RESOLVED, DISMISSED)' })
  @UsePipes(new ZodValidationPipe(updateAlertSchema))
  updateAlert(
    @Param('id') id: string,
    @Body() dto: UpdateAlertDto,
    @Req() req: Request,
  ) {
    return this.watchlistsService.updateAlert(id, dto, req.user as SessionUser);
  }
}
