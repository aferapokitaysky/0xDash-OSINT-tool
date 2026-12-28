import { Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AuthGuard } from '@nestjs/passport';
import { Request } from 'express';
import { Role, SessionUser } from '@osint/types';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { SearchService } from './search.service';

@ApiTags('Search')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  @Roles(Role.ADMIN, Role.ANALYST, Role.VIEWER)
  @ApiOperation({ summary: 'Global full-text search across investigations, entities, findings, provider results, and graph notes' })
  search(
    @Req() req: Request,
    @Query('q') q?: string,
    @Query('type') type?: string,
    @Query('limit') limit?: string,
  ) {
    return this.searchService.search(req.user as SessionUser, q ?? '', type, limit);
  }

  @Post('reindex')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Reindex all intelligence documents into OpenSearch' })
  reindex() {
    return this.searchService.reindexAll();
  }
}
