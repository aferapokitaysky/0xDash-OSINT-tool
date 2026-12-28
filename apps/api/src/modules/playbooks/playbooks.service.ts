import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EntityKind, SessionUser } from '@osint/types';
import { AccessControlService } from '../../common/access-control.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProviderRegistry } from '../providers/provider.registry';
import { ProvidersService } from '../providers/providers.service';

export interface PlaybookStepTemplate {
  label: string;
  providers: string[];
  depth: number;
  neighborKinds?: EntityKind[];
}

export interface PlaybookTemplate {
  id: string;
  name: string;
  description: string;
  targetKinds: EntityKind[];
  steps: PlaybookStepTemplate[];
}

export interface RunPlaybookDto {
  entityId: string;
  playbookId?: string;
  customSteps?: Array<{
    label: string;
    providers: string[];
    depth?: number;
  }>;
  forceRefresh?: boolean;
}

export interface PlaybookQueuedJob {
  stepIndex: number;
  stepLabel: string;
  depth: number;
  entityId: string;
  entityValue: string;
  entityKind: EntityKind;
  jobId: string | undefined;
  providers: string[];
}

export const PLAYBOOK_TEMPLATES: PlaybookTemplate[] = [
  {
    id: 'phishing-domain',
    name: 'Фишинг-домен',
    description:
      'Глубокий анализ фишинговых доменов и URL: DNS/WHOIS/RDAP, TLS-сертификаты, трекеры, Wayback-архив, Threat Intel и 1-hop инфраструктура.',
    targetKinds: [EntityKind.DOMAIN, EntityKind.URL],
    steps: [
      {
        label: 'Базовый анализ домена / URL',
        depth: 0,
        providers: [
          'dns',
          'whois',
          'rdap-whois',
          'ssl-cert',
          'http-headers',
          'web-tech-trackers',
          'wayback',
          'wayback-diff',
          'threat-intel',
        ],
      },
      {
        label: '1-hop инфраструктура (IP / домены)',
        depth: 1,
        neighborKinds: [EntityKind.IP, EntityKind.DOMAIN],
        providers: [
          'ip-geo',
          'shodan',
          'reverse-ip-otx',
          'vpn-proxy-tor',
          'nvd-cisa-kev',
        ],
      },
    ],
  },
  {
    id: 'crypto-tracing',
    name: 'Крипто-трассировка',
    description:
      'Трассировка криптокошельков, транзакций, ENS-имён и связанных контрагентов на глубину 1 hop.',
    targetKinds: [EntityKind.CRYPTO_WALLET],
    steps: [
      {
        label: 'Анализ исходного кошелька',
        depth: 0,
        providers: ['crypto-blockchain', 'etherscan', 'ens-resolver'],
      },
      {
        label: 'Кошельки-контрагенты (1-hop)',
        depth: 1,
        neighborKinds: [EntityKind.CRYPTO_WALLET],
        providers: ['crypto-blockchain', 'etherscan', 'ens-resolver'],
      },
    ],
  },
  {
    id: 'username-deanon',
    name: 'Деанон по нику',
    description:
      'Поиск цифрового следа по никнейму или email: соцсети, Telegram, утечки GitHub, PGP-ключи, HIBP и перекрёстное обогащение связанных аккаунтов.',
    targetKinds: [EntityKind.USERNAME, EntityKind.EMAIL],
    steps: [
      {
        label: 'Первичный поиск по нику / email',
        depth: 0,
        providers: [
          'username-osint',
          'telegram-public',
          'github-email-leak',
          'pgp-keyserver',
          'email-intel',
          'sherlock',
          'holehe',
        ],
      },
      {
        label: 'Связанные EMAIL / USERNAME соседи',
        depth: 1,
        neighborKinds: [EntityKind.EMAIL, EntityKind.USERNAME],
        providers: ['email-intel', 'pgp-keyserver', 'hibp', 'username-osint'],
      },
    ],
  },
  {
    id: 'infra-footprint',
    name: 'Инфраструктура и ASN',
    description:
      'Картирование сетевой инфраструктуры, поддоменов, ASN/BGP, открытых портов, favicon-хешей, JS-эндпоинтов и уязвимостей соседей.',
    targetKinds: [EntityKind.IP, EntityKind.DOMAIN, EntityKind.ASN],
    steps: [
      {
        label: 'Разведка корневого узла инфраструктуры',
        depth: 0,
        providers: [
          'dns',
          'crtsh',
          'passive-subdomains',
          'ip-geo',
          'bgp-asn',
          'bgpview-peeringdb',
          'port-scan',
          'shodan',
          'favicon-hash',
          'js-endpoint-miner',
        ],
      },
      {
        label: '1-hop сетевые соседи и CVE',
        depth: 1,
        neighborKinds: [EntityKind.IP, EntityKind.DOMAIN, EntityKind.ASN],
        providers: ['ip-geo', 'bgpview-peeringdb', 'reverse-ip-otx', 'nvd-cisa-kev'],
      },
    ],
  },
];

const MAX_NEIGHBORS_PER_STEP = 6;

@Injectable()
export class PlaybooksService {
  private readonly logger = new Logger(PlaybooksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accessControl: AccessControlService,
    private readonly providersService: ProvidersService,
    private readonly providerRegistry: ProviderRegistry,
  ) {}

  listTemplates(): PlaybookTemplate[] {
    return PLAYBOOK_TEMPLATES;
  }

  async runPlaybook(
    investigationId: string,
    dto: RunPlaybookDto,
    user: SessionUser,
  ) {
    const investigation = await this.prisma.investigation.findUnique({
      where: { id: investigationId },
      select: { id: true },
    });
    if (!investigation) {
      throw new NotFoundException(`Investigation ${investigationId} not found`);
    }

    const canAccessInv = await this.accessControl.canAccessInvestigation(
      user,
      investigationId,
    );
    if (!canAccessInv) {
      throw new ForbiddenException('Access denied to this investigation');
    }

    const rootEntity = await this.prisma.entity.findUnique({
      where: { id: dto.entityId },
      select: { id: true, kind: true, value: true },
    });
    if (!rootEntity) {
      throw new NotFoundException(`Entity ${dto.entityId} not found`);
    }

    const canAccessRoot = await this.accessControl.canAccessEntity(
      user,
      dto.entityId,
    );
    if (!canAccessRoot) {
      throw new ForbiddenException('Access denied to this entity');
    }

    let steps: PlaybookStepTemplate[];
    let resolvedPlaybookId: string;

    if (dto.customSteps && dto.customSteps.length > 0) {
      steps = dto.customSteps.slice(0, 5).map((s, idx) => ({
        label: s.label,
        providers: Array.from(new Set(s.providers.map((p) => p.trim()).filter(Boolean))).slice(0, 15),
        depth: s.depth ?? idx,
      }));
      resolvedPlaybookId = dto.playbookId?.trim() || 'custom';
    } else if (dto.playbookId) {
      const template = PLAYBOOK_TEMPLATES.find((t) => t.id === dto.playbookId);
      if (!template) {
        throw new NotFoundException(`Playbook "${dto.playbookId}" not found`);
      }
      steps = template.steps;
      resolvedPlaybookId = template.id;
    } else {
      throw new BadRequestException(
        'Either playbookId or a non-empty customSteps array must be provided',
      );
    }

    const MAX_JOBS_PER_RUN = 15;
    const queuedJobs: PlaybookQueuedJob[] = [];
    let cachedNeighbors: Array<{ id: string; kind: EntityKind; value: string }> | null = null;

    for (let stepIndex = 0; stepIndex < steps.length; stepIndex++) {
      if (queuedJobs.length >= MAX_JOBS_PER_RUN) break;
      const step = steps[stepIndex];
      if (!step.providers.length) continue;

      if (step.depth === 0) {
        try {
          const res = await this.providersService.requestEnrichment(
            rootEntity.id,
            {
              providers: step.providers,
              forceRefresh: dto.forceRefresh,
            },
            user,
          );
          queuedJobs.push({
            stepIndex,
            stepLabel: step.label,
            depth: 0,
            entityId: rootEntity.id,
            entityValue: rootEntity.value,
            entityKind: rootEntity.kind as EntityKind,
            jobId: res.jobId,
            providers: step.providers,
          });
        } catch (err) {
          this.logger.warn(
            `Playbook ${resolvedPlaybookId} step ${stepIndex} failed for root ${rootEntity.id}: ${(err as Error).message}`,
          );
        }
        continue;
      }

      // Depth >= 1: find up to 6 accessible 1-hop neighbor entities
      if (cachedNeighbors === null) {
        cachedNeighbors = await this.findAccessibleNeighbors(rootEntity.id, user);
      }

      const matchingNeighbors = cachedNeighbors
        .filter((neighbor) => this.neighborMatchesStep(neighbor.kind, step))
        .slice(0, MAX_NEIGHBORS_PER_STEP);

      for (const neighbor of matchingNeighbors) {
        try {
          const res = await this.providersService.requestEnrichment(
            neighbor.id,
            {
              providers: step.providers,
              forceRefresh: dto.forceRefresh,
            },
            user,
          );
          queuedJobs.push({
            stepIndex,
            stepLabel: step.label,
            depth: step.depth,
            entityId: neighbor.id,
            entityValue: neighbor.value,
            entityKind: neighbor.kind,
            jobId: res.jobId,
            providers: step.providers,
          });
        } catch (err) {
          this.logger.warn(
            `Playbook ${resolvedPlaybookId} step ${stepIndex} failed for neighbor ${neighbor.id}: ${(err as Error).message}`,
          );
        }
      }
    }

    await this.prisma.activityLog.create({
      data: {
        actorId: user.id,
        action: 'playbook.run',
        targetType: 'Investigation',
        targetId: investigationId,
        metadata: {
          playbookId: resolvedPlaybookId,
          rootEntityId: rootEntity.id,
          totalQueued: queuedJobs.length,
          jobIds: queuedJobs
            .map((j) => j.jobId)
            .filter((id): id is string => typeof id === 'string'),
        },
      },
    });

    return {
      playbookId: resolvedPlaybookId,
      rootEntityId: rootEntity.id,
      queuedJobs,
      totalQueued: queuedJobs.length,
    };
  }

  private async findAccessibleNeighbors(
    rootEntityId: string,
    user: SessionUser,
  ): Promise<Array<{ id: string; kind: EntityKind; value: string }>> {
    const accessible = this.accessControl.entityAccessWhere(user);
    const relations = await this.prisma.entityRelation.findMany({
      where: {
        OR: [{ fromId: rootEntityId }, { toId: rootEntityId }],
        from: accessible,
        to: accessible,
      },
      include: {
        from: { select: { id: true, kind: true, value: true } },
        to: { select: { id: true, kind: true, value: true } },
      },
      orderBy: [{ confidence: 'desc' }, { createdAt: 'desc' }],
      take: 30,
    });

    const seen = new Set<string>([rootEntityId]);
    const neighbors: Array<{ id: string; kind: EntityKind; value: string }> = [];

    for (const rel of relations) {
      const candidate = rel.fromId === rootEntityId ? rel.to : rel.from;
      if (!candidate || seen.has(candidate.id)) continue;
      seen.add(candidate.id);
      neighbors.push({
        id: candidate.id,
        kind: candidate.kind as EntityKind,
        value: candidate.value,
      });
    }

    return neighbors;
  }

  private neighborMatchesStep(
    neighborKind: EntityKind,
    step: PlaybookStepTemplate,
  ): boolean {
    if (step.neighborKinds && step.neighborKinds.length > 0) {
      if (step.neighborKinds.includes(neighborKind)) return true;
    }

    const registered = step.providers
      .map((name) => this.providerRegistry.getProvider(name))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));

    if (registered.length > 0) {
      return registered.some((provider) => provider.supports(neighborKind));
    }

    // If none of the step providers are registered yet, allow linked neighbors
    return !step.neighborKinds || step.neighborKinds.length === 0;
  }
}
