import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role, SessionUser } from '@osint/types';
import { Request } from 'express';
import { z } from 'zod';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PlaybooksService, RunPlaybookDto } from './playbooks.service';

const runPlaybookSchema = z.object({
  entityId: z.string().min(1),
  playbookId: z.string().min(1).max(100).optional(),
  customSteps: z
    .array(
      z.object({
        label: z.string().min(1).max(160),
        providers: z.array(z.string().min(1).max(80)).min(1).max(30),
        depth: z.number().int().min(0).max(2).optional(),
      }),
    )
    .max(10)
    .optional(),
  forceRefresh: z.boolean().optional(),
});

@ApiTags('Playbooks')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Controller('playbooks')
export class PlaybooksController {
  constructor(private readonly playbooksService: PlaybooksService) {}

  @Get()
  @Roles(Role.ADMIN, Role.ANALYST, Role.VIEWER)
  @ApiOperation({ summary: 'List built-in OSINT playbook templates' })
  listTemplates() {
    return this.playbooksService.listTemplates();
  }

  @Post('investigations/:investigationId/run')
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({ summary: 'Run an OSINT playbook on an entity in an investigation' })
  runPlaybook(
    @Param('investigationId') investigationId: string,
    @Body(new ZodValidationPipe(runPlaybookSchema)) dto: RunPlaybookDto,
    @Req() req: Request,
  ) {
    return this.playbooksService.runPlaybook(
      investigationId,
      dto,
      req.user as SessionUser,
    );
  }
}
