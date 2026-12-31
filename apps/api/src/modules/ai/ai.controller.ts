import { Body, Controller, Delete, Get, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role, SessionUser } from '@osint/types';
import { Request } from 'express';
import { z } from 'zod';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AiService, AnalyzeInvestigationDto, StoredAiChatMessage } from './ai.service';

const SAFE_MODEL_RE = /^[a-zA-Z0-9._:/-]{1,80}$/;

const optionalSafeModel = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.string().regex(SAFE_MODEL_RE).optional(),
);

const analyzeInvestigationSchema = z.object({
  provider: z.enum(['gemini', 'ollama']).optional(),
  language: z.enum(['ru', 'uk', 'en']).optional(),
  model: optionalSafeModel,
});

const agentRunSchema = z.object({
  prompt: z.string().trim().min(1).max(24_000),
  provider: z.enum(['gemini', 'ollama']).optional(),
  language: z.enum(['ru', 'uk', 'en']).optional(),
  model: optionalSafeModel,
  maxIterations: z.number().int().min(1).max(16).optional(),
  previousInteractionId: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().min(1).max(200).optional(),
  ),
});

const aiConfigSchema = z.object({
  geminiApiKey: z.string().max(256).optional(),
  geminiModel: z.string().regex(SAFE_MODEL_RE).optional(),
  ollamaUrl: z.string().max(512).optional(),
  ollamaModel: z.string().regex(SAFE_MODEL_RE).optional(),
});

const chatHistorySaveSchema = z.object({
  messages: z
    .array(
      z.object({
        id: z.string().min(1).max(120),
        role: z.enum(['user', 'assistant']),
        text: z.string().max(100_000),
        pinned: z.array(z.record(z.unknown())).max(50).optional(),
        result: z.record(z.unknown()).optional(),
        createdAt: z.string().max(64),
        error: z.string().max(4000).optional(),
      }),
    )
    .max(100),
  interactionId: z.string().max(200).nullable().optional(),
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

  @Get('models')
  @Roles(Role.ADMIN, Role.ANALYST, Role.VIEWER)
  @ApiOperation({ summary: 'List live generative Gemini models available for the configured API key' })
  listModels() {
    return this.aiService.listGeminiModels();
  }

  @Post('models/probe')
  @Roles(Role.ADMIN)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Probe a Gemini API key and return all generative models available for it (ADMIN only)' })
  probeModels(
    @Body(
      new ZodValidationPipe(
        z.object({
          geminiApiKey: z.string().min(10).max(256),
        }),
      ),
    )
    dto: { geminiApiKey: string },
  ) {
    return this.aiService.probeGeminiModels(dto.geminiApiKey);
  }

  @Put('config')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Save and hot-activate AI API key / model / Ollama URL (ADMIN only)' })
  setConfig(
    @Body(new ZodValidationPipe(aiConfigSchema))
    dto: { geminiApiKey?: string; geminiModel?: string; ollamaUrl?: string; ollamaModel?: string },
  ) {
    return this.aiService.setUiConfig(dto);
  }

  @Delete('config')
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'Clear UI-saved AI configuration and revert to .env defaults (ADMIN only)' })
  clearConfig() {
    return this.aiService.clearUiConfig();
  }

  @Post('investigations/:id/analyze')
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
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
    );
  }

  @Post('investigations/:id/agent')
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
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
      language?: 'ru' | 'uk' | 'en';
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

  @Post('investigations/:id/progress')
  @Throttle({ default: { limit: 240, ttl: 60_000 } })
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({ summary: 'Emit live AI agent execution progress step to investigation WebSocket room' })
  emitProgress(
    @Param('id') id: string,
    @Body(
      new ZodValidationPipe(
        z.object({
          iteration: z.number().int().min(0).max(50).optional(),
          phase: z.enum(['thinking', 'tool_start', 'tool_done', 'synthesizing']),
          tool: z.string().max(80).optional(),
          summary: z.string().min(1).max(300),
          ok: z.boolean().optional(),
        }),
      ),
    )
    dto: {
      iteration?: number;
      phase: 'thinking' | 'tool_start' | 'tool_done' | 'synthesizing';
      tool?: string;
      summary: string;
      ok?: boolean;
    },
    @Req() req: Request,
  ) {
    return this.aiService.emitAgentProgress(id, dto, req.user as SessionUser);
  }

  @Get('investigations/:id/chat')
  @Roles(Role.ADMIN, Role.ANALYST, Role.VIEWER)
  @ApiOperation({ summary: 'Load persisted AI chat history for an investigation' })
  getChatHistory(@Param('id') id: string, @Req() req: Request) {
    return this.aiService.getChatHistory(id, req.user as SessionUser);
  }

  @Put('investigations/:id/chat')
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({ summary: 'Persist AI chat history for an investigation in PostgreSQL' })
  saveChatHistory(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(chatHistorySaveSchema))
    dto: { messages: StoredAiChatMessage[]; interactionId?: string | null },
    @Req() req: Request,
  ) {
    return this.aiService.saveChatHistory(id, dto, req.user as SessionUser);
  }

  @Delete('investigations/:id/chat')
  @Roles(Role.ADMIN, Role.ANALYST)
  @ApiOperation({ summary: 'Clear persisted AI chat history for an investigation' })
  clearChatHistory(@Param('id') id: string, @Req() req: Request) {
    return this.aiService.clearChatHistory(id, req.user as SessionUser);
  }
}
