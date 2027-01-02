import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as dns from 'node:dns/promises';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as path from 'node:path';
import { SessionUser } from '@osint/types';
import { AccessControlService } from '../../common/access-control.service';
import { SystemSettingsService } from '../../common/system-settings.service';
import { EventsGateway } from '../events/events.gateway';
import { PrismaService } from '../prisma/prisma.service';

export type AiProviderName = 'gemini' | 'ollama';
export type AiLanguage = 'ru' | 'uk' | 'en';

export interface AnalyzeInvestigationDto {
  provider?: AiProviderName;
  language?: AiLanguage;
  model?: string;
}

export interface AiStatusResponse {
  geminiConfigured: boolean;
  ollamaConfigured: boolean;
  defaultProvider: AiProviderName | null;
  geminiModel: string;
  ollamaModel: string;
  maskedGeminiKey: string | null;
  geminiKeySource: 'ui' | 'env' | null;
  ollamaUrlConfigured: string | null;
  ollamaSource: 'ui' | 'env' | null;
}

export interface AiHypothesis {
  title: string;
  confidence: number;
  reasoning: string;
}

export interface AiAnalysisResponse {
  provider: AiProviderName;
  model: string;
  language: AiLanguage;
  generatedAt: string;
  summary: string;
  hypotheses: AiHypothesis[];
  contradictions: string[];
  nextSteps: string[];
  reportMarkdown: string;
}

export interface AiModelOption {
  id: string;
  displayName: string;
  description: string;
  category: 'pro' | 'flash' | 'preview' | 'other';
  badge: string;
  inputTokenLimit?: number;
  outputTokenLimit?: number;
}

export interface AiModelsResponse {
  source: 'live' | 'fallback';
  fetchedAt: string;
  models: AiModelOption[];
}

export interface StoredAiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  pinned?: Array<Record<string, unknown>>;
  result?: Record<string, unknown>;
  createdAt: string;
  error?: string;
}

export interface AiChatHistoryResponse {
  messages: StoredAiChatMessage[];
  interactionId: string | null;
  updatedAt: string | null;
}

const GEMINI_FALLBACK_CHAIN = [
  'gemini-2.5-flash',
  'gemini-flash-latest',
  'gemini-2.0-flash',
  'gemini-flash-lite-latest',
];

const FALLBACK_GEMINI_MODELS: AiModelOption[] = [
  {
    id: 'gemini-2.5-flash',
    displayName: 'Gemini 2.5 Flash',
    description: 'Сбалансированное рассуждение с thinking и многошаговым OSINT',
    category: 'flash',
    badge: 'Recommended',
    inputTokenLimit: 1_048_576,
  },
  {
    id: 'gemini-2.5-pro',
    displayName: 'Gemini 2.5 Pro',
    description: 'Максимальная глубина анализа для сложных расследований',
    category: 'pro',
    badge: 'Pro',
    inputTokenLimit: 1_048_576,
  },
  {
    id: 'gemini-2.0-flash',
    displayName: 'Gemini 2.0 Flash',
    description: 'Быстрые ответы и резервная модель при лимитах',
    category: 'flash',
    badge: 'Fast',
    inputTokenLimit: 1_048_576,
  },
];

const EXCLUDED_MODEL_SUBSTRINGS = [
  'embedding',
  'aqa',
  'imagen',
  'veo',
  'tts',
  'lyria',
  'audio',
  'image-generation',
  'robotics',
  'computer-use',
  'bisection',
  'gemini-1.0',
  'gemini-1.5',
];

const SEVERITY_RANK: Record<string, number> = {
  CRITICAL: 5,
  HIGH: 4,
  MEDIUM: 3,
  LOW: 2,
  INFO: 1,
};

const CONTEXT_CHAR_BUDGET = 12_000;
const REQUEST_TIMEOUT_MS = 60_000;

@Injectable()
export class AiService implements OnModuleInit {
  private readonly logger = new Logger(AiService.name);
  private readonly configFile = path.join(process.cwd(), '.osint-ai-config.json');
  private uiConfig: {
    geminiApiKey?: string;
    geminiModel?: string;
    ollamaUrl?: string;
    ollamaModel?: string;
  } = {};
  private modelsCache: { keyHash: string; expiresAt: number; payload: AiModelsResponse } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly accessControl: AccessControlService,
    private readonly configService: ConfigService,
    private readonly systemSettings: SystemSettingsService,
    private readonly events: EventsGateway,
  ) {}

  async onModuleInit() {
    await this.loadUiConfig();
  }

  private normalizeUiConfig(parsed: Record<string, unknown> | null | undefined) {
    if (!parsed || typeof parsed !== 'object') return {};
    return {
      ...(typeof parsed.geminiApiKey === 'string' && parsed.geminiApiKey.trim()
        ? { geminiApiKey: parsed.geminiApiKey.trim() }
        : {}),
      ...(typeof parsed.geminiModel === 'string' && parsed.geminiModel.trim()
        ? { geminiModel: parsed.geminiModel.trim() }
        : {}),
      ...(typeof parsed.ollamaUrl === 'string' && parsed.ollamaUrl.trim()
        ? { ollamaUrl: parsed.ollamaUrl.trim() }
        : {}),
      ...(typeof parsed.ollamaModel === 'string' && parsed.ollamaModel.trim()
        ? { ollamaModel: parsed.ollamaModel.trim() }
        : {}),
    };
  }

  private async loadUiConfig() {
    const fromDb = await this.systemSettings.getJson<Record<string, unknown>>('ai.config');
    if (fromDb && Object.keys(fromDb).length > 0) {
      this.uiConfig = this.normalizeUiConfig(fromDb);
      return;
    }

    try {
      if (fs.existsSync(this.configFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.configFile, 'utf8')) as Record<string, unknown>;
        this.uiConfig = this.normalizeUiConfig(parsed);
        if (Object.keys(this.uiConfig).length > 0) {
          await this.systemSettings.setJson('ai.config', this.uiConfig).catch(() => undefined);
        }
      }
    } catch (err) {
      this.logger.warn(`Failed to load saved AI config: ${(err as Error).message}`);
    }
  }

  private async persistUiConfig() {
    try {
      await this.systemSettings.setJson('ai.config', this.uiConfig);
    } catch (err) {
      this.logger.warn(`Failed to persist AI config to DB: ${(err as Error).message}`);
    }
  }

  private maskKey(key?: string | null): string | null {
    if (!key) return null;
    if (key.length <= 8) return `${key.slice(0, 2)}••••`;
    return `${key.slice(0, 4)}••••${key.slice(-4)}`;
  }

  private resolveSecrets() {
    const envGeminiKey = this.configService.get<string>('GEMINI_API_KEY')?.trim() || '';
    const envOllamaUrl = this.configService.get<string>('OLLAMA_URL')?.trim() || '';
    const geminiApiKey = this.uiConfig.geminiApiKey || envGeminiKey;
    const ollamaUrl = this.uiConfig.ollamaUrl || envOllamaUrl;
    const geminiModel =
      this.uiConfig.geminiModel ||
      this.configService.get<string>('GEMINI_MODEL')?.trim() ||
      'gemini-2.5-flash';
    const ollamaModel =
      this.uiConfig.ollamaModel ||
      this.configService.get<string>('OLLAMA_MODEL')?.trim() ||
      'llama3.1';
    return {
      geminiApiKey,
      ollamaUrl,
      geminiModel,
      ollamaModel,
      geminiKeySource: this.uiConfig.geminiApiKey ? ('ui' as const) : envGeminiKey ? ('env' as const) : null,
      ollamaSource: this.uiConfig.ollamaUrl ? ('ui' as const) : envOllamaUrl ? ('env' as const) : null,
    };
  }

  async setUiConfig(dto: {
    geminiApiKey?: string;
    geminiModel?: string;
    ollamaUrl?: string;
    ollamaModel?: string;
  }): Promise<AiStatusResponse> {
    if (dto.geminiApiKey !== undefined) {
      const clean = dto.geminiApiKey.trim();
      if (clean) {
        if (clean.length < 10) throw new BadRequestException('Gemini API key is too short');
        this.uiConfig.geminiApiKey = clean;
      } else {
        delete this.uiConfig.geminiApiKey;
      }
    }
    if (dto.geminiModel !== undefined) {
      const clean = dto.geminiModel.trim();
      if (clean) this.uiConfig.geminiModel = clean;
      else delete this.uiConfig.geminiModel;
    }
    if (dto.ollamaUrl !== undefined) {
      const clean = dto.ollamaUrl.trim();
      if (clean) {
        let parsed: URL;
        try {
          parsed = new URL(clean);
        } catch {
          throw new BadRequestException('Invalid Ollama URL');
        }
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          throw new BadRequestException('Ollama URL must use http or https');
        }
        if (parsed.username || parsed.password) {
          throw new BadRequestException('Ollama URL must not include embedded credentials');
        }
        const hostLower = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
        const isMetadataIp = (ip: string): boolean => {
          const cleanIp = ip.replace(/^\[|\]$/g, '').toLowerCase();
          // IPv4 link-local / AWS/GCP/Azure/Alibaba metadata
          if (cleanIp.startsWith('169.254.') || cleanIp === '100.100.100.200') return true;
          // IPv6 link-local (fe80::/10) and AWS EC2 IPv6 IMDS
          if (/^fe[89ab][0-9a-f]:/i.test(cleanIp) || cleanIp === 'fd00:ec2::254') return true;
          // IPv4-mapped IPv6 (::ffff:169.254.169.254 or hex ::ffff:a9fe:a9fe)
          if (cleanIp.startsWith('::ffff:')) {
            const mapped = cleanIp.slice(7);
            if (mapped.startsWith('169.254.') || mapped === '100.100.100.200' || mapped.startsWith('a9fe:')) return true;
          }
          // NAT64 (64:ff9b::/96) and 6to4 (2002:a9fe:...)
          if (cleanIp.startsWith('64:ff9b::') || cleanIp.startsWith('2002:a9fe:')) return true;
          return false;
        };
        const isMetadataOrLinkLocal =
          hostLower === 'metadata.google.internal' ||
          hostLower === 'metadata.goog' ||
          hostLower === 'instance-data' ||
          isMetadataIp(hostLower) ||
          /^\d+$/.test(hostLower); // Reject obfuscated decimal IP literals like 2852039166
        if (isMetadataOrLinkLocal) {
          throw new BadRequestException('Ollama URL cannot target cloud metadata or link-local endpoints');
        }
        // Resolve non-IP hostnames to prevent DNS-based metadata SSRF (still allows localhost/LAN Ollama)
        if (!net.isIP(hostLower) && hostLower !== 'localhost' && hostLower !== 'host.docker.internal') {
          try {
            const records = await dns.lookup(hostLower, { all: true, verbatim: true });
            if (records.some((r) => isMetadataIp(r.address))) {
              throw new BadRequestException('Ollama URL resolves to a blocked metadata/link-local address');
            }
          } catch (err) {
            if (err instanceof BadRequestException) throw err;
            // Unresolvable hostnames on local Docker networks may resolve only from ai-agent; allow
          }
        }
        this.uiConfig.ollamaUrl = clean.replace(/\/$/, '');
      } else {
        delete this.uiConfig.ollamaUrl;
      }
    }
    if (dto.ollamaModel !== undefined) {
      const clean = dto.ollamaModel.trim();
      if (clean) this.uiConfig.ollamaModel = clean;
      else delete this.uiConfig.ollamaModel;
    }
    await this.persistUiConfig();
    this.modelsCache = null;
    return this.getStatus();
  }

  async clearUiConfig(): Promise<AiStatusResponse> {
    this.uiConfig = {};
    this.modelsCache = null;
    await this.systemSettings.delete('ai.config');
    try {
      if (fs.existsSync(this.configFile)) fs.unlinkSync(this.configFile);
    } catch {
      // ignore
    }
    return this.getStatus();
  }

  private async fetchLiveGeminiModels(apiKey: string): Promise<AiModelOption[]> {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
      headers: { 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const errJson = (await res.json()) as { error?: { message?: string } };
        if (errJson?.error?.message) detail = errJson.error.message;
      } catch {
        // ignore parse errors
      }
      throw new BadRequestException(`Gemini API отклонил ключ: ${detail}`);
    }
    const data = (await res.json()) as {
      models?: Array<{
        name?: string;
        displayName?: string;
        description?: string;
        supportedGenerationMethods?: string[];
        inputTokenLimit?: number;
        outputTokenLimit?: number;
      }>;
    };

    const parsed: AiModelOption[] = [];
    for (const raw of data.models ?? []) {
      const methods = raw.supportedGenerationMethods ?? [];
      if (!methods.includes('generateContent')) continue;
      const id = (raw.name ?? '').replace(/^models\//, '').trim();
      if (!id) continue;
      const lower = id.toLowerCase();
      if (!lower.startsWith('gemini')) continue;
      if (EXCLUDED_MODEL_SUBSTRINGS.some((bad) => lower.includes(bad))) continue;

      let category: AiModelOption['category'] = 'other';
      let badge = 'Gemini';
      if (lower.includes('preview') || lower.includes('exp') || lower.includes('thinking')) {
        category = 'preview';
        badge = lower.includes('thinking') ? 'Thinking' : lower.includes('exp') ? 'Exp' : 'Preview';
      } else if (lower.includes('pro') || lower.includes('carbon') || lower.includes('neon') || lower.includes('ultra')) {
        category = 'pro';
        badge = lower.includes('ultra') ? 'Ultra' : 'Pro';
      } else if (lower.includes('flash') || lower.includes('lite') || lower.includes('helium')) {
        category = 'flash';
        badge = lower.includes('lite') ? 'Lite' : 'Flash';
      }

      parsed.push({
        id,
        displayName: (raw.displayName || id).trim(),
        description: (raw.description || '').trim(),
        category,
        badge,
        inputTokenLimit: typeof raw.inputTokenLimit === 'number' ? raw.inputTokenLimit : undefined,
        outputTokenLimit: typeof raw.outputTokenLimit === 'number' ? raw.outputTokenLimit : undefined,
      });
    }

    const categoryRank: Record<AiModelOption['category'], number> = {
      pro: 0,
      flash: 1,
      preview: 2,
      other: 3,
    };
    parsed.sort((a, b) => {
      const cDiff = categoryRank[a.category] - categoryRank[b.category];
      if (cDiff !== 0) return cDiff;
      return b.id.localeCompare(a.id);
    });
    return parsed;
  }

  async probeGeminiModels(geminiApiKey: string): Promise<AiModelsResponse> {
    const clean = geminiApiKey.trim();
    if (clean.length < 10) {
      throw new BadRequestException('Введите корректный Gemini API Key');
    }
    const models = await this.fetchLiveGeminiModels(clean);
    return {
      source: 'live',
      fetchedAt: new Date().toISOString(),
      models,
    };
  }

  async listGeminiModels(): Promise<AiModelsResponse> {
    const { geminiApiKey } = this.resolveSecrets();
    if (!geminiApiKey) {
      return {
        source: 'fallback',
        fetchedAt: new Date().toISOString(),
        models: FALLBACK_GEMINI_MODELS,
      };
    }

    const keyHash = `${geminiApiKey.slice(0, 6)}:${geminiApiKey.slice(-4)}:${geminiApiKey.length}`;
    if (this.modelsCache && this.modelsCache.keyHash === keyHash && Date.now() < this.modelsCache.expiresAt) {
      return this.modelsCache.payload;
    }

    try {
      const parsed = await this.fetchLiveGeminiModels(geminiApiKey);
      const payload: AiModelsResponse = {
        source: parsed.length > 0 ? 'live' : 'fallback',
        fetchedAt: new Date().toISOString(),
        models: parsed.length > 0 ? parsed : FALLBACK_GEMINI_MODELS,
      };
      this.modelsCache = {
        keyHash,
        expiresAt: Date.now() + 10 * 60_000,
        payload,
      };
      return payload;
    } catch (err) {
      this.logger.warn(`Failed to fetch live Gemini models: ${(err as Error).message}`);
      return {
        source: 'fallback',
        fetchedAt: new Date().toISOString(),
        models: FALLBACK_GEMINI_MODELS,
      };
    }
  }

  getStatus(): AiStatusResponse {
    const resolved = this.resolveSecrets();
    const geminiConfigured = Boolean(resolved.geminiApiKey);
    const ollamaConfigured = Boolean(resolved.ollamaUrl);
    const defaultProvider: AiProviderName | null = geminiConfigured
      ? 'gemini'
      : ollamaConfigured
        ? 'ollama'
        : null;

    return {
      geminiConfigured,
      ollamaConfigured,
      defaultProvider,
      geminiModel: resolved.geminiModel,
      ollamaModel: resolved.ollamaModel,
      maskedGeminiKey: this.maskKey(resolved.geminiApiKey),
      geminiKeySource: resolved.geminiKeySource,
      ollamaUrlConfigured: resolved.ollamaUrl || null,
      ollamaSource: resolved.ollamaSource,
    };
  }

  async runAutonomousAgent(
    investigationId: string,
    dto: {
      prompt: string;
      provider?: AiProviderName;
      language?: AiLanguage;
      model?: string;
      maxIterations?: number;
      previousInteractionId?: string;
    },
    user: SessionUser,
    authHeader?: string,
  ): Promise<
    AiAnalysisResponse & {
      actions?: Array<{ iteration: number; tool: string; arguments: Record<string, unknown>; summary: string; ok: boolean }>;
      boardMutated?: boolean;
      interactionId?: string | null;
      viaPythonAgent?: boolean;
    }
  > {
    const allowed = await this.accessControl.canAccessInvestigation(user, investigationId);
    if (!allowed) {
      throw new ForbiddenException('Access denied to this investigation');
    }

    const resolved = this.resolveSecrets();
    const internalSecret = this.configService.get<string>('AI_AGENT_INTERNAL_SECRET')?.trim() || '';
    const agentUrl = (this.configService.get<string>('AI_AGENT_URL') || 'http://ai-agent:8001').replace(/\/$/, '');

    // Load recent persisted conversation history (with compact digest of earlier turns for long sessions)
    let recentChatHistory: Array<{ role: 'user' | 'assistant'; text: string }> = [];
    try {
      const storedChat = await this.systemSettings.getJson<{ messages?: StoredAiChatMessage[] }>(
        this.chatStorageKey(investigationId),
      );
      if (Array.isArray(storedChat?.messages)) {
        const cleanMsgs = storedChat.messages.filter(
          (m) => (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim() && !m.error,
        );
        if (cleanMsgs.length > 10) {
          const earlier = cleanMsgs.slice(0, -8);
          const earlierDigest = earlier
            .slice(-12)
            .map((m) => `[${m.role === 'user' ? 'Analyst' : 'AI'}]: ${m.text.trim().slice(0, 180)}`)
            .join('\n');
          recentChatHistory.push({
            role: 'assistant',
            text: `Earlier conversation summary (${earlier.length} turns):\n${earlierDigest.slice(0, 1800)}`,
          });
          for (const m of cleanMsgs.slice(-8)) {
            recentChatHistory.push({ role: m.role, text: m.text.trim().slice(0, 1400) });
          }
        } else {
          recentChatHistory = cleanMsgs.map((m) => ({ role: m.role, text: m.text.trim().slice(0, 1400) }));
        }
      }
    } catch {
      // non-fatal
    }

    try {
      const res = await fetch(`${agentUrl}/agent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authHeader ? { Authorization: authHeader } : {}),
          ...(internalSecret ? { 'X-Internal-Secret': internalSecret } : {}),
          ...(resolved.geminiApiKey ? { 'X-Gemini-Api-Key': resolved.geminiApiKey } : {}),
          ...(resolved.ollamaUrl ? { 'X-Ollama-Url': resolved.ollamaUrl } : {}),
        },
        body: JSON.stringify({
          investigationId,
          prompt: dto.prompt,
          provider: dto.provider ?? 'gemini',
          language: dto.language ?? 'ru',
          model: dto.model,
          maxIterations: dto.maxIterations ?? 12,
          previousInteractionId: dto.previousInteractionId,
          chatHistory: recentChatHistory,
        }),
        signal: AbortSignal.timeout(180_000),
      });
      if (res.ok) {
        const data = (await res.json()) as any;
        await this.prisma.activityLog.create({
          data: {
            actorId: user.id,
            action: 'ai.agent_run',
            targetType: 'Investigation',
            targetId: investigationId,
            metadata: {
              provider: data.provider,
              model: data.model,
              actionsCount: Array.isArray(data.actions) ? data.actions.length : 0,
              boardMutated: Boolean(data.boardMutated),
            },
          },
        }).catch(() => {});
        return { ...data, viaPythonAgent: true };
      }
      if (res.status === 429) {
        let detail =
          'Лимит запросов Google Gemini API (HTTP 429) временно исчерпан для всех резервных моделей. Подождите 30–60 секунд, выберите другую модель или подключите локальную Ollama в Настройках.';
        try {
          const errJson = (await res.json()) as { detail?: string; message?: string };
          if (typeof errJson?.detail === 'string' && errJson.detail.trim()) {
            detail = errJson.detail.trim();
          } else if (typeof errJson?.message === 'string' && errJson.message.trim()) {
            detail = errJson.message.trim();
          }
        } catch {
          // ignore
        }
        throw new HttpException(detail, HttpStatus.TOO_MANY_REQUESTS);
      }
      this.logger.warn(`Python ai-agent returned HTTP ${res.status}, falling back to built-in analyzer`);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      this.logger.warn(`Python ai-agent unreachable (${(err as Error).message}), falling back to built-in analyzer`);
    }

    const fallback = await this.analyzeInvestigation(investigationId, dto, user);
    return { ...fallback, actions: [], boardMutated: false, viaPythonAgent: false };
  }

  async emitAgentProgress(
    investigationId: string,
    payload: {
      iteration?: number;
      phase: 'thinking' | 'tool_start' | 'tool_done' | 'synthesizing';
      tool?: string;
      summary: string;
      ok?: boolean;
    },
    user: SessionUser,
  ): Promise<{ ok: boolean }> {
    const allowed = await this.accessControl.canAccessInvestigation(user, investigationId);
    if (!allowed) throw new ForbiddenException('Access denied to this investigation');
    try {
      if (this.events?.server) {
        this.events.emitToRoom(`investigation:${investigationId}`, 'ai.progress', {
          investigationId,
          ...payload,
          at: Date.now(),
        });
      }
    } catch {
      // non-fatal
    }
    return { ok: true };
  }

  private chatStorageKey(investigationId: string): string {
    return `ai.chat.${investigationId}`;
  }

  async getChatHistory(
    investigationId: string,
    user: SessionUser,
  ): Promise<AiChatHistoryResponse> {
    const allowed = await this.accessControl.canAccessInvestigation(user, investigationId);
    if (!allowed) {
      throw new ForbiddenException('Access denied to this investigation');
    }
    const stored = await this.systemSettings.getJson<AiChatHistoryResponse>(
      this.chatStorageKey(investigationId),
    );
    if (!stored || !Array.isArray(stored.messages)) {
      return { messages: [], interactionId: null, updatedAt: null };
    }
    return {
      messages: stored.messages.slice(-100),
      interactionId: typeof stored.interactionId === 'string' ? stored.interactionId : null,
      updatedAt: typeof stored.updatedAt === 'string' ? stored.updatedAt : null,
    };
  }

  async saveChatHistory(
    investigationId: string,
    dto: { messages: StoredAiChatMessage[]; interactionId?: string | null },
    user: SessionUser,
  ): Promise<AiChatHistoryResponse> {
    const allowed = await this.accessControl.canAccessInvestigation(user, investigationId);
    if (!allowed) {
      throw new ForbiddenException('Access denied to this investigation');
    }
    const payload: AiChatHistoryResponse = {
      messages: (dto.messages ?? []).slice(-100),
      interactionId: dto.interactionId?.trim() || null,
      updatedAt: new Date().toISOString(),
    };
    const serializedBytes = Buffer.byteLength(JSON.stringify(payload), 'utf8');
    if (serializedBytes > 1_048_576) {
      throw new BadRequestException('AI chat history payload exceeds the 1 MB limit');
    }
    await this.systemSettings.setJson(this.chatStorageKey(investigationId), payload);
    return payload;
  }

  async clearChatHistory(
    investigationId: string,
    user: SessionUser,
  ): Promise<{ cleared: boolean }> {
    const allowed = await this.accessControl.canAccessInvestigation(user, investigationId);
    if (!allowed) {
      throw new ForbiddenException('Access denied to this investigation');
    }
    await this.systemSettings.delete(this.chatStorageKey(investigationId));
    return { cleared: true };
  }

  async analyzeInvestigation(
    investigationId: string,
    dto: AnalyzeInvestigationDto,
    user: SessionUser,
  ): Promise<AiAnalysisResponse> {
    const investigation = await this.prisma.investigation.findUnique({
      where: { id: investigationId },
      include: {
        graphState: true,
      },
    });

    if (!investigation) {
      throw new NotFoundException(`Investigation ${investigationId} not found`);
    }

    const allowed = await this.accessControl.canAccessInvestigation(
      user,
      investigationId,
    );
    if (!allowed) {
      throw new ForbiddenException('Access denied to this investigation');
    }

    const status = this.getStatus();
    const provider: AiProviderName | null = dto.provider ?? status.defaultProvider;

    if (!provider) {
      throw new ServiceUnavailableException(
        'No AI provider configured. Set GEMINI_API_KEY or OLLAMA_URL in environment.',
      );
    }

    if (provider === 'gemini' && !status.geminiConfigured) {
      throw new BadRequestException(
        'Gemini provider is not configured (missing GEMINI_API_KEY).',
      );
    }

    if (provider === 'ollama' && !status.ollamaConfigured) {
      throw new BadRequestException(
        'Ollama provider is not configured (missing OLLAMA_URL).',
      );
    }

    const language: AiLanguage = dto.language === 'en' || dto.language === 'uk' ? dto.language : 'ru';
    const model =
      dto.model?.trim() ||
      (provider === 'gemini' ? status.geminiModel : status.ollamaModel);

    const contextPayload = await this.buildInvestigationContext(
      investigation,
      user,
    );

    const { systemPrompt, userPrompt } = this.buildPrompts(
      contextPayload,
      language,
    );

    const rawText =
      provider === 'gemini'
        ? await this.callGemini(model, systemPrompt, userPrompt)
        : await this.callOllama(model, systemPrompt, userPrompt);

    const parsed = this.parseAnalysisJson(rawText, language);
    const generatedAt = new Date().toISOString();

    await this.prisma.activityLog.create({
      data: {
        actorId: user.id,
        action: 'ai.analyze',
        targetType: 'Investigation',
        targetId: investigationId,
        metadata: {
          provider,
          model,
          language,
          hypothesesCount: parsed.hypotheses.length,
          contradictionsCount: parsed.contradictions.length,
          nextStepsCount: parsed.nextSteps.length,
        },
      },
    });

    return {
      provider,
      model,
      language,
      generatedAt,
      ...parsed,
    };
  }

  private async buildInvestigationContext(
    investigation: {
      id: string;
      title: string;
      description: string | null;
      status: string;
      tags: string[];
      graphState: { data: unknown } | null;
    },
    user: SessionUser,
  ): Promise<string> {
    const attached = await this.prisma.investigationEntity.findMany({
      where: { investigationId: investigation.id },
      orderBy: { addedAt: 'desc' },
      take: 40,
      include: {
        entity: {
          select: {
            id: true,
            kind: true,
            value: true,
            findings: {
              orderBy: { createdAt: 'desc' },
              take: 15,
              select: {
                source: true,
                type: true,
                severity: true,
                score: true,
                title: true,
                description: true,
              },
            },
            results: {
              where: { status: 'OK' },
              orderBy: { fetchedAt: 'desc' },
              take: 10,
              select: {
                provider: true,
                data: true,
                fetchedAt: true,
              },
            },
          },
        },
      },
    });

    const entityIds = attached.map((row) => row.entity.id);
    const entityLabelById = new Map<string, string>(
      attached.map((row) => [
        row.entity.id,
        `${row.entity.kind}:${row.entity.value}`,
      ]),
    );

    const accessible = this.accessControl.entityAccessWhere(user);
    const relations =
      entityIds.length > 0
        ? await this.prisma.entityRelation.findMany({
            where: {
              OR: [
                { fromId: { in: entityIds } },
                { toId: { in: entityIds } },
              ],
              from: accessible,
              to: accessible,
            },
            include: {
              from: { select: { id: true, kind: true, value: true } },
              to: { select: { id: true, kind: true, value: true } },
            },
            orderBy: { confidence: 'desc' },
            take: 60,
          })
        : [];

    const allFindings = attached
      .flatMap((row) =>
        row.entity.findings.map((f) => ({
          entity: `${row.entity.kind}:${row.entity.value}`,
          source: f.source,
          type: f.type,
          severity: f.severity,
          score: f.score,
          title: f.title,
          description: f.description.slice(0, 240),
        })),
      )
      .sort((a, b) => {
        const rankDiff =
          (SEVERITY_RANK[b.severity] ?? 0) - (SEVERITY_RANK[a.severity] ?? 0);
        if (rankDiff !== 0) return rankDiff;
        return b.score - a.score;
      })
      .slice(0, 40);

    const graphData =
      investigation.graphState?.data &&
      typeof investigation.graphState.data === 'object' &&
      !Array.isArray(investigation.graphState.data)
        ? (investigation.graphState.data as Record<string, unknown>)
        : null;

    const graphNotes = graphData?.notes ?? undefined;

    const baseContext: Record<string, unknown> = {
      investigation: {
        title: investigation.title,
        description: investigation.description?.slice(0, 1000) ?? null,
        status: investigation.status,
        tags: investigation.tags,
      },
      entities: attached.map((row) => ({
        kind: row.entity.kind,
        value: row.entity.value,
        notes: row.notes?.slice(0, 200) ?? undefined,
        tags: row.tags.length ? row.tags : undefined,
      })),
      findings: allFindings,
      relations: relations.map((rel) => ({
        from:
          entityLabelById.get(rel.fromId) ??
          `${rel.from.kind}:${rel.from.value}`,
        relation: rel.relation,
        to:
          entityLabelById.get(rel.toId) ?? `${rel.to.kind}:${rel.to.value}`,
        confidence: rel.confidence,
        source: rel.source,
      })),
      graphNotes:
        graphNotes !== undefined
          ? this.truncateJsonValue(graphNotes, 1200)
          : undefined,
    };

    const providerSummaries: Array<{
      entity: string;
      provider: string;
      summary: unknown;
    }> = [];

    const currentSize = JSON.stringify(baseContext).length;
    const remainingBudget = Math.max(0, CONTEXT_CHAR_BUDGET - currentSize - 256);
    let providerCharsUsed = 0;

    for (const row of attached) {
      const seenProviders = new Set<string>();
      for (const res of row.entity.results) {
        if (seenProviders.has(res.provider)) continue;
        seenProviders.add(res.provider);
        if (!res.data) continue;

        const compact = this.compactProviderData(res.data);
        const entry = {
          entity: `${row.entity.kind}:${row.entity.value}`,
          provider: res.provider,
          summary: compact,
        };
        const entryLen = JSON.stringify(entry).length + 2;
        if (providerCharsUsed + entryLen > remainingBudget) break;

        providerSummaries.push(entry);
        providerCharsUsed += entryLen;
      }
      if (providerCharsUsed >= remainingBudget) break;
    }

    baseContext.providerResultsSummary = providerSummaries;

    const serialized = JSON.stringify(baseContext, null, 2);
    if (serialized.length > CONTEXT_CHAR_BUDGET) {
      return `${serialized.slice(0, CONTEXT_CHAR_BUDGET)}\n... [truncated]`;
    }
    return serialized;
  }

  private compactProviderData(data: unknown): unknown {
    if (data === null || data === undefined) return null;
    if (typeof data === 'string') return data.slice(0, 180);
    if (typeof data !== 'object') return data;
    if (Array.isArray(data)) {
      return data.slice(0, 6).map((item) => this.compactProviderData(item));
    }

    const obj = data as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    let keys = 0;
    for (const [k, v] of Object.entries(obj)) {
      if (keys >= 10) break;
      if (v === null || v === undefined || v === '') continue;
      if (Array.isArray(v) && v.length === 0) continue;
      if (typeof v === 'string') {
        out[k] = v.slice(0, 160);
      } else if (Array.isArray(v)) {
        out[k] = v.slice(0, 6).map((item) =>
          typeof item === 'string'
            ? item.slice(0, 100)
            : typeof item === 'object' && item !== null
              ? '[object]'
              : item,
        );
      } else if (typeof v === 'object') {
        const sub = JSON.stringify(v);
        out[k] = sub.length > 160 ? `${sub.slice(0, 160)}...` : v;
      } else {
        out[k] = v;
      }
      keys++;
    }
    return out;
  }

  private truncateJsonValue(value: unknown, maxChars: number): unknown {
    const raw = typeof value === 'string' ? value : JSON.stringify(value);
    if (raw.length <= maxChars) return value;
    return `${raw.slice(0, maxChars)}...`;
  }

  private buildPrompts(
    contextJson: string,
    language: AiLanguage,
  ): { systemPrompt: string; userPrompt: string } {
    const langInstruction =
      language === 'ru'
        ? 'Respond strictly in Russian (Русский язык).'
        : language === 'uk' ? 'Respond strictly in Ukrainian (українська мова).' : 'Respond strictly in English.';

    const systemPrompt = [
      'You are an elite OSINT & Cyber Threat Intelligence senior analyst.',
      'Analyze the provided investigation case data objectively, citing concrete entities, findings, relations, and infrastructure indicators from the context.',
      'Do not fabricate indicators that are not present in the data.',
      langInstruction,
      'Return ONLY a valid JSON object with the exact schema:',
      '{',
      '  "summary": "string — concise executive summary of the case",',
      '  "hypotheses": [',
      '    { "title": "string", "confidence": 0.0-1.0, "reasoning": "string" }',
      '  ],',
      '  "contradictions": ["string — gaps, anomalies, or conflicting signals"],',
      '  "nextSteps": ["string — prioritized, actionable OSINT pivot recommendations"],',
      '  "reportMarkdown": "string — structured Markdown intelligence brief with headings and bullet points"',
      '}',
    ].join('\n');

    const userPrompt = `Analyze this OSINT investigation dataset and produce the strict JSON intelligence assessment:\n\n${contextJson}`;

    return { systemPrompt, userPrompt };
  }

  private async callGemini(
    model: string,
    systemPrompt: string,
    userPrompt: string,
  ): Promise<string> {
    const apiKey = this.resolveSecrets().geminiApiKey;
    if (!apiKey) {
      throw new BadRequestException('GEMINI_API_KEY is not configured');
    }

    const candidates = Array.from(
      new Set([model.trim(), ...GEMINI_FALLBACK_CHAIN].filter(Boolean)),
    );

    let lastStatus = 503;
    let lastBody = '';
    let sawRateLimit = false;
    let res: Response | null = null;

    for (const candidateModel of candidates) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        candidateModel,
      )}:generateContent`;

      for (let attempt = 0; attempt < 2; attempt++) {
        res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: systemPrompt }],
            },
            contents: [
              {
                role: 'user',
                parts: [{ text: userPrompt }],
              },
            ],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.2,
            },
          }),
        });

        if (res.ok) break;
        lastStatus = res.status;
        lastBody = await res.text().catch(() => '');

        if (res.status === 429) {
          sawRateLimit = true;
          if (attempt === 0) {
            this.logger.warn(`Gemini model '${candidateModel}' hit HTTP 429; retrying in 2s`);
            await new Promise((r) => setTimeout(r, 2000));
            continue;
          }
          this.logger.warn(`Gemini model '${candidateModel}' exhausted (429); trying next fallback model`);
          break;
        }
        if (res.status === 503 || res.status === 500 || res.status === 504) {
          if (attempt === 0) {
            this.logger.warn(`Gemini model '${candidateModel}' returned HTTP ${res.status}; retrying in 1.5s`);
            await new Promise((r) => setTimeout(r, 1500));
            continue;
          }
          this.logger.warn(`Gemini model '${candidateModel}' unavailable (${res.status}); trying next fallback model`);
          break;
        }
        if (res.status === 404) {
          this.logger.warn(`Gemini model '${candidateModel}' not found (404); trying next fallback model`);
          break;
        }
        break;
      }

      if (res?.ok) break;
      if (lastStatus !== 429 && lastStatus !== 503 && lastStatus !== 500 && lastStatus !== 504 && lastStatus !== 404) {
        break;
      }
    }

    if (!res || !res.ok) {
      this.logger.error(
        `Gemini API error (${lastStatus}): ${lastBody.slice(0, 400)}`,
      );
      if (sawRateLimit || lastStatus === 429) {
        throw new HttpException(
          'Лимит запросов Google Gemini API (HTTP 429) временно исчерпан для всех резервных моделей. Подождите 30–60 секунд, выберите другую модель или подключите локальную Ollama в Настройках.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw new ServiceUnavailableException(
        `Gemini API request failed with HTTP ${lastStatus}`,
      );
    }

    const json = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const text =
      json.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim() ?? '';

    if (!text) {
      throw new ServiceUnavailableException(
        'Gemini API returned an empty response',
      );
    }
    return text;
  }

  private async callOllama(
    model: string,
    systemPrompt: string,
    userPrompt: string,
  ): Promise<string> {
    const baseUrl = this.resolveSecrets().ollamaUrl.replace(/\/+$/, '');
    if (!baseUrl) {
      throw new BadRequestException('OLLAMA_URL is not configured');
    }

    const url = `${baseUrl}/api/chat`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      body: JSON.stringify({
        model,
        format: 'json',
        stream: false,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      this.logger.error(
        `Ollama API error (${res.status}): ${errBody.slice(0, 400)}`,
      );
      throw new ServiceUnavailableException(
        `Ollama API request failed with HTTP ${res.status}`,
      );
    }

    const json = (await res.json()) as {
      message?: { content?: string };
      response?: string;
    };

    const text = (json.message?.content ?? json.response ?? '').trim();
    if (!text) {
      throw new ServiceUnavailableException(
        'Ollama API returned an empty response',
      );
    }
    return text;
  }

  private parseAnalysisJson(
    rawText: string,
    language: AiLanguage,
  ): Omit<
    AiAnalysisResponse,
    'provider' | 'model' | 'language' | 'generatedAt'
  > {
    const cleaned = this.stripMarkdownFences(rawText);
    let parsed: Record<string, unknown> | null = null;

    try {
      const candidate = JSON.parse(cleaned);
      if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
        parsed = candidate as Record<string, unknown>;
      }
    } catch {
      const firstBrace = cleaned.indexOf('{');
      const lastBrace = cleaned.lastIndexOf('}');
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        try {
          const candidate = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
          if (
            candidate &&
            typeof candidate === 'object' &&
            !Array.isArray(candidate)
          ) {
            parsed = candidate as Record<string, unknown>;
          }
        } catch {
          parsed = null;
        }
      }
    }

    if (!parsed) {
      const fallbackHeading =
        language === 'ru' ? '## Аналитический отчёт' : language === 'uk' ? '## Аналітичний звіт' : '## Intelligence Report';
      return {
        summary: cleaned.slice(0, 600),
        hypotheses: [],
        contradictions: [],
        nextSteps: [],
        reportMarkdown: `${fallbackHeading}\n\n${cleaned}`,
      };
    }

    const summary =
      typeof parsed.summary === 'string' && parsed.summary.trim()
        ? parsed.summary.trim()
        : cleaned.slice(0, 500);

    const hypotheses: AiHypothesis[] = Array.isArray(parsed.hypotheses)
      ? parsed.hypotheses
          .filter(
            (h): h is Record<string, unknown> =>
              Boolean(h) && typeof h === 'object',
          )
          .map((h) => ({
            title:
              typeof h.title === 'string' && h.title.trim()
                ? h.title.trim()
                : 'Hypothesis',
            confidence: this.normalizeConfidence(h.confidence),
            reasoning:
              typeof h.reasoning === 'string' ? h.reasoning.trim() : '',
          }))
      : [];

    const contradictions = this.normalizeStringList(parsed.contradictions);
    const nextSteps = this.normalizeStringList(parsed.nextSteps);

    const reportMarkdown =
      typeof parsed.reportMarkdown === 'string' && parsed.reportMarkdown.trim()
        ? parsed.reportMarkdown.trim()
        : this.buildFallbackMarkdown(
            summary,
            hypotheses,
            contradictions,
            nextSteps,
            language,
          );

    return {
      summary,
      hypotheses,
      contradictions,
      nextSteps,
      reportMarkdown,
    };
  }

  private stripMarkdownFences(text: string): string {
    const trimmed = text.trim();
    const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    return match ? match[1].trim() : trimmed;
  }

  private normalizeConfidence(value: unknown): number {
    if (typeof value === 'number' && Number.isFinite(value)) {
      if (value > 1 && value <= 100) return Math.round((value / 100) * 100) / 100;
      return Math.min(1, Math.max(0, Math.round(value * 100) / 100));
    }
    if (typeof value === 'string') {
      const lower = value.trim().toLowerCase();
      if (lower === 'high' || lower === 'высокая') return 0.85;
      if (lower === 'medium' || lower === 'средняя') return 0.6;
      if (lower === 'low' || lower === 'низкая') return 0.3;
      const num = Number(lower.replace('%', ''));
      if (Number.isFinite(num)) {
        return num > 1 ? Math.min(1, num / 100) : Math.min(1, Math.max(0, num));
      }
    }
    return 0.5;
  }

  private normalizeStringList(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return value
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean);
  }

  private buildFallbackMarkdown(
    summary: string,
    hypotheses: AiHypothesis[],
    contradictions: string[],
    nextSteps: string[],
    language: AiLanguage,
  ): string {
    const isRu = language === 'ru';
    const isUk = language === 'uk';
    const sections: string[] = [
      `## ${isRu ? 'Резюме' : isUk ? 'Підсумок' : 'Executive Summary'}\n\n${summary}`,
    ];

    if (hypotheses.length > 0) {
      sections.push(
        `## ${isRu ? 'Гипотезы' : isUk ? 'Гіпотези' : 'Hypotheses'}\n\n${hypotheses
          .map(
            (h) =>
              `- **${h.title}** (${Math.round(h.confidence * 100)}%): ${h.reasoning}`,
          )
          .join('\n')}`,
      );
    }

    if (contradictions.length > 0) {
      sections.push(
        `## ${isRu ? 'Противоречия и пробелы' : isUk ? 'Суперечності та прогалини' : 'Contradictions & Gaps'}\n\n${contradictions
          .map((c) => `- ${c}`)
          .join('\n')}`,
      );
    }

    if (nextSteps.length > 0) {
      sections.push(
        `## ${isRu ? 'Следующие шаги' : isUk ? 'Наступні кроки' : 'Recommended Next Steps'}\n\n${nextSteps
          .map((s) => `- ${s}`)
          .join('\n')}`,
      );
    }

    return sections.join('\n\n');
  }
}
