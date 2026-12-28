import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Role, SessionUser } from '@osint/types';
import { Request } from 'express';
import { z } from 'zod';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AiService, AnalyzeInvestigationDto } from './ai.service';

const analyzeInvestigationSchema = z.object({
  provider: z.enum(['gemini', 'ollama']).optional(),
  language: z.enum(['ru', 'en']).optional(),
  model: z.string().min(1).max(120).optional(),
});

const agentRunSchema = z.object({
  prompt: z.string().min(1).max(4000),
  provider: z.enum(['gemini', 'ollama']).optional(),
  language: z.enum(['ru', 'en']).optional(),
  model: z.string().min(1).max(120).optional(),
  maxIterations: z.number().int().min(1).max(10).optional(),
  previousInteractionId: z.string().optional(),
});

@ApiTags('AI')
@ApiBearerAuth()
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Get('status')
  @Roles(Role.ADMIN, Role.ANALYST, Role.VIEWER)
  @ApiOperation({ summary: 'Check AI analyst provider configuration status' })
  getStatus() {
    return this.aiService.getStatus();
  }

  @Post('investigations/:id/analyze')
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({
    summary: 'Run AI OSINT analyst on an investigation case (Gemini or Ollama)',
  })
  analyzeInvestigation(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(analyzeInvestigationSchema))
    dto: AnalyzeInvestigationDto,
    @Req() req: Request,
  ) {
    return this.aiService.analyzeInvestigation(
      id,
      dto ?? {},
      req.user as SessionUser,
      req.headers.authorization,
    );
  }

  @Post('investigations/:id/agent')
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({
    summary: 'Run autonomous multi-step Gemini OSINT Agent with RAG & live graph mutations (via Python ai-agent container)',
  })
  runAgent(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(agentRunSchema))
    dto: {
      prompt: string;
      provider?: 'gemini' | 'ollama';
      language?: 'ru' | 'en';
      model?: string;
      maxIterations?: number;
      previousInteractionId?: string;
    },
    @Req() req: Request,
  ) {
    return this.aiService.runAutonomousAgent(
      id,
      dto,
      req.user as SessionUser,
      req.headers.authorization,
    );
  }
}
