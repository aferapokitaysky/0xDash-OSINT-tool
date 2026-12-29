import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { SessionUser } from '@osint/types';
import { AccessControlService } from '../../common/access-control.service';
import { PrismaService } from '../prisma/prisma.service';
import { supportsBlockscout } from './evm-history';

@Injectable()
export class WalletMonitorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessControlService,
    @InjectQueue('wallet-monitor') private readonly queue: Queue,
  ) {}

  private async assertAccess(investigationId: string, user: SessionUser) {
    if (!(await this.access.canAccessInvestigation(user, investigationId))) throw new ForbiddenException('Нет доступа к расследованию');
  }

  async start(investigationId: string, entityId: string, rawChain: string, user: SessionUser) {
    await this.assertAccess(investigationId, user);
    const chain = rawChain.trim().toUpperCase();
    if (!['TRX', 'BTC', 'SOL', 'TON', 'AVAX', 'BNB'].includes(chain) && !supportsBlockscout(chain)) throw new BadRequestException('Мониторинг этой сети ещё не подключён');
    if (chain === 'BNB' && !process.env.ETHERSCAN_API_KEY?.trim()) throw new BadRequestException('Для BNB нужен ETHERSCAN_API_KEY с доступом к BNB Smart Chain');
    let link = await this.prisma.investigationEntity.findUnique({
      where: { investigationId_entityId: { investigationId, entityId } },
      include: { entity: true },
    });
    if (!link) {
      // Auto-attach wallets discovered on the board via EntityRelation (e.g. after +1 hop or crypto trace)
      const boardLinks = await this.prisma.investigationEntity.findMany({
        where: { investigationId },
        select: { entityId: true },
      });
      const boardEntityIds = boardLinks.map((b) => b.entityId);
      if (boardEntityIds.length > 0) {
        const rel = await this.prisma.entityRelation.findFirst({
          where: {
            OR: [
              { fromId: entityId, toId: { in: boardEntityIds } },
              { toId: entityId, fromId: { in: boardEntityIds } },
            ],
          },
          select: { id: true },
        });
        if (rel) {
          const ent = await this.prisma.entity.findUnique({ where: { id: entityId } });
          if (ent && ent.kind === 'CRYPTO_WALLET') {
            link = await this.prisma.investigationEntity.upsert({
              where: { investigationId_entityId: { investigationId, entityId } },
              create: { investigationId, entityId, addedById: user.id },
              update: {},
              include: { entity: true },
            });
          }
        }
      }
    }
    if (!link || link.entity.kind !== 'CRYPTO_WALLET') throw new NotFoundException('Кошелёк не привязан к расследованию');
    const address = link.entity.value.trim();
    if (chain === 'TRX' && !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) throw new BadRequestException('Укажите адрес TRON в формате Base58');
    if (chain === 'BTC' && !/^(?:bc1[a-z0-9]{25,62}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/.test(address)) throw new BadRequestException('Укажите адрес Bitcoin');
    if (chain === 'SOL' && !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) throw new BadRequestException('Укажите адрес Solana');
    if (chain === 'TON' && !/^(?:(?:EQ|UQ|kQ|0Q)[A-Za-z0-9_-]{46}|-?\d:[a-fA-F0-9]{64})$/.test(address)) throw new BadRequestException('Укажите адрес TON');
    if ((chain === 'AVAX' || chain === 'BNB' || supportsBlockscout(chain)) && !/^0x[a-fA-F0-9]{40}$/.test(address)) throw new BadRequestException('Укажите адрес EVM');
    const monitor = await this.prisma.walletMonitor.upsert({
      where: { investigationId_entityId_chain: { investigationId, entityId, chain } },
      create: { investigationId, entityId, ownerId: user.id, address, chain },
      update: { active: true, ownerId: user.id, status: 'PENDING', error: null },
    });
    await this.queue.add('sync', { monitorId: monitor.id }, { jobId: `wallet-${monitor.id}`, removeOnComplete: true, removeOnFail: true });
    return monitor;
  }

  async get(investigationId: string, entityId: string | undefined, user: SessionUser) {
    await this.assertAccess(investigationId, user);
    if (entityId !== undefined && entityId !== '') {
      if (typeof entityId !== 'string' || entityId.length > 80) throw new BadRequestException('Некорректный идентификатор кошелька');
      return this.prisma.walletMonitor.findMany({ where: { investigationId, entityId }, orderBy: { createdAt: 'desc' } });
    }
    return this.prisma.walletMonitor.findMany({ where: { investigationId }, orderBy: { createdAt: 'desc' } });
  }

  async history(investigationId: string, monitorId: string, user: SessionUser, cursor?: string) {
    await this.assertAccess(investigationId, user);
    const monitor = await this.prisma.walletMonitor.findFirst({ where: { id: monitorId, investigationId } });
    if (!monitor) throw new NotFoundException('Мониторинг не найден');
    if (cursor && !(await this.prisma.walletTransfer.findFirst({ where: { id: cursor, monitorId }, select: { id: true } }))) {
      throw new BadRequestException('Некорректный курсор');
    }
    const rows = await this.prisma.walletTransfer.findMany({
      where: { monitorId }, orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }], take: 51,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const items = rows.slice(0, 50);
    return { items, nextCursor: rows.length > 50 ? items[items.length - 1].id : null };
  }

  async stop(investigationId: string, monitorId: string, user: SessionUser) {
    await this.assertAccess(investigationId, user);
    const monitor = await this.prisma.walletMonitor.findFirst({ where: { id: monitorId, investigationId } });
    if (!monitor) throw new NotFoundException('Мониторинг не найден');
    return this.prisma.walletMonitor.update({ where: { id: monitor.id }, data: { active: false, status: 'PAUSED' } });
  }
}
