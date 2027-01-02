import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { SessionUser } from '@osint/types';
import { AccessControlService } from '../../common/access-control.service';
import { normalizeEntityValue } from '../../common/normalize-entity';
import { PrismaService } from '../prisma/prisma.service';
import { supportsBlockscout } from './evm-history';
import { historicalPrice } from './crypto-price';
import { fetchBitcoinUtxos } from './bitcoin-utxo';
import { parseUtxoTransactionGraph } from './utxo-transaction-graph';
import { EventsGateway } from '../events/events.gateway';

@Injectable()
export class WalletMonitorService {
  private readonly logger = new Logger(WalletMonitorService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessControlService,
    @InjectQueue('wallet-monitor') private readonly queue: Queue,
    @Optional() private readonly events?: EventsGateway,
  ) {}

  private async assertAccess(investigationId: string, user: SessionUser) {
    if (!(await this.access.canAccessInvestigation(user, investigationId))) throw new ForbiddenException('Нет доступа к расследованию');
  }

  async start(investigationId: string, entityId: string, rawChain: string, user: SessionUser) {
    await this.assertAccess(investigationId, user);
    const chain = rawChain.trim().toUpperCase();
    if (!['TRX', 'BTC', 'LTC', 'DASH', 'DOGE', 'BCH', 'SOL', 'TON', 'AVAX', 'BNB'].includes(chain) && !supportsBlockscout(chain)) throw new BadRequestException('Мониторинг этой сети ещё не подключён');
    if (chain === 'BNB' && !process.env.ETHERSCAN_API_KEY?.trim()) throw new BadRequestException('Для BNB нужен ETHERSCAN_API_KEY с доступом к BNB Smart Chain');
    let link = await this.prisma.investigationEntity.findUnique({
      where: { investigationId_entityId: { investigationId, entityId } },
      include: { entity: true },
    });
    if (!link) {
      if (!(await this.access.canAccessEntity(user, entityId))) {
        throw new ForbiddenException('Нет доступа к указанному кошельку');
      }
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
    if (chain === 'LTC' && !/^(?:ltc1[a-z0-9]{25,62}|[LM3][1-9A-HJ-NP-Za-km-z]{25,34})$/.test(address)) throw new BadRequestException('Укажите прозрачный адрес Litecoin');
    if (chain === 'DASH' && !/^[X7][1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) throw new BadRequestException('Укажите адрес Dash');
    if (chain === 'DOGE' && !/^[D9A][1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) throw new BadRequestException('Укажите адрес Dogecoin');
    if (chain === 'BCH' && !/^bitcoincash:[qp][ac-hj-np-z02-9]{41,61}$/.test(address)) throw new BadRequestException('Укажите адрес Bitcoin Cash полностью, начиная с bitcoincash:');
    if (chain === 'SOL' && !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) throw new BadRequestException('Укажите адрес Solana');
    if (chain === 'TON' && !/^(?:(?:EQ|UQ|kQ|0Q)[A-Za-z0-9_-]{46}|-?\d:[a-fA-F0-9]{64})$/.test(address)) throw new BadRequestException('Укажите адрес TON');
    if ((chain === 'AVAX' || chain === 'BNB' || supportsBlockscout(chain)) && !/^0x[a-fA-F0-9]{40}$/.test(address)) throw new BadRequestException('Укажите адрес EVM');
    const monitor = await this.prisma.walletMonitor.upsert({
      where: { investigationId_entityId_chain: { investigationId, entityId, chain } },
      create: { investigationId, entityId, ownerId: user.id, address, chain, historyProvider: chain === 'ETH' ? 'routescan' : 'default' },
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
    const [rows, total] = await Promise.all([
      this.prisma.walletTransfer.findMany({
        where: { monitorId }, orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }], take: 51,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      }),
      this.prisma.walletTransfer.count({ where: { monitorId } }),
    ]);
    const items = rows.slice(0, 50);
    return { items, total, nextCursor: rows.length > 50 ? items[items.length - 1].id : null };
  }

  async stop(investigationId: string, monitorId: string, user: SessionUser) {
    await this.assertAccess(investigationId, user);
    const monitor = await this.prisma.walletMonitor.findFirst({ where: { id: monitorId, investigationId } });
    if (!monitor) throw new NotFoundException('Мониторинг не найден');
    return this.prisma.walletMonitor.update({ where: { id: monitor.id }, data: { active: false, status: 'PAUSED' } });
  }

  async rescan(investigationId: string, monitorId: string, user: SessionUser) {
    await this.assertAccess(investigationId, user);
    const monitor = await this.prisma.walletMonitor.findFirst({ where: { id: monitorId, investigationId } });
    if (!monitor) throw new NotFoundException('Мониторинг не найден');
    if (monitor.active) throw new ConflictException('Сначала остановите мониторинг');
    const job = await this.queue.getJob(`wallet-${monitor.id}`);
    if (job) {
      const state = await job.getState();
      if (state === 'active') throw new ConflictException('Дождитесь завершения текущего задания');
      try { await job.remove(); } catch { throw new ConflictException('Дождитесь завершения текущего задания'); }
    }
    const useRoutescan = monitor.chain === 'ETH' && monitor.historyProvider === 'default'
      && await this.prisma.walletTransfer.count({ where: { monitorId: monitor.id } }) === 0;
    const updated = await this.prisma.walletMonitor.updateMany({
      where: { id: monitor.id, active: false },
      data: { active: true, ownerId: user.id, status: 'PENDING', error: null, cursor: null, stream: 'native', backfillDone: false, scanSince: null, scanUntil: null, lastCheckedAt: null, ...(useRoutescan ? { historyProvider: 'routescan' } : {}) },
    });
    if (updated.count !== 1) throw new ConflictException('Состояние мониторинга изменилось. Обновите страницу.');
    await this.queue.add('sync', { monitorId: monitor.id }, { jobId: `wallet-${monitor.id}`, removeOnComplete: true, removeOnFail: true });
    return this.prisma.walletMonitor.findUniqueOrThrow({ where: { id: monitor.id } });
  }

  async price(investigationId: string, monitorId: string, transferId: string, user: SessionUser) {
    await this.assertAccess(investigationId, user);
    const transfer = await this.prisma.walletTransfer.findFirst({
      where: { id: transferId, monitorId, monitor: { investigationId } },
      include: { monitor: { select: { chain: true } } },
    });
    if (!transfer) throw new NotFoundException('Транзакция не найдена');
    try {
      return { price: await historicalPrice(transfer.monitor.chain, transfer.source, transfer.data, transfer.occurredAt) };
    } catch {
      throw new ServiceUnavailableException('Не удалось получить историческую цену. Повторите позже.');
    }
  }

  async utxos(investigationId: string, monitorId: string, user: SessionUser) {
    await this.assertAccess(investigationId, user);
    const monitor = await this.prisma.walletMonitor.findFirst({ where: { id: monitorId, investigationId } });
    if (!monitor) throw new NotFoundException('Мониторинг не найден');
    if (monitor.chain !== 'BTC') throw new BadRequestException('UTXO доступны только для Bitcoin');
    try {
      return { items: await fetchBitcoinUtxos(monitor.address), source: 'Blockstream', observedAt: new Date().toISOString() };
    } catch {
      throw new ServiceUnavailableException('Не удалось загрузить UTXO. Повторите позже.');
    }
  }

  async addTransactionToGraph(investigationId: string, monitorId: string, transferId: string, user: SessionUser) {
    await this.assertAccess(investigationId, user);
    const transfer = await this.prisma.walletTransfer.findFirst({
      where: { id: transferId, monitorId, monitor: { investigationId } },
      include: { monitor: { select: { chain: true, address: true } } },
    });
    if (!transfer) throw new NotFoundException('Транзакция не найдена');
    const chain = transfer.monitor.chain;
    if (chain !== 'BTC' && chain !== 'LTC' && chain !== 'DASH' && chain !== 'DOGE' && chain !== 'BCH') throw new BadRequestException('Для этой сети схема входов и выходов пока недоступна');
    const graph = parseUtxoTransactionGraph(chain, transfer.data, transfer.monitor.address);
    const result = await this.prisma.$transaction(async (tx) => {
      const transactionEntity = await tx.entity.upsert({
        where: { kind_normalized: { kind: 'HASH', normalized: graph.txid } },
        create: { kind: 'HASH', value: graph.txid, normalized: graph.txid, createdById: user.id },
        update: {},
      });
      await tx.investigationEntity.upsert({
        where: { investigationId_entityId: { investigationId, entityId: transactionEntity.id } },
        create: { investigationId, entityId: transactionEntity.id, addedById: user.id, notes: `Транзакция ${chain} · ${transfer.occurredAt.toISOString()}` },
        update: {},
      });
      const participantIds = new Map<string, string>();
      for (const edge of graph.edges) {
        let entityId = participantIds.get(edge.address);
        if (!entityId) {
          const normalized = normalizeEntityValue('CRYPTO_WALLET', edge.address);
          const entity = await tx.entity.upsert({
            where: { kind_normalized: { kind: 'CRYPTO_WALLET', normalized } },
            create: { kind: 'CRYPTO_WALLET', value: edge.address, normalized, createdById: user.id },
            update: {},
          });
          if (entity.value !== edge.address && entity.normalized !== normalized) {
            throw new ConflictException('Адрес на доске отличается регистром от адреса источника');
          }
          entityId = entity.id;
          participantIds.set(edge.address, entity.id);
          await tx.investigationEntity.upsert({
            where: { investigationId_entityId: { investigationId, entityId } },
            create: { investigationId, entityId, addedById: user.id },
            update: {},
          });
        }
        const fromId = edge.direction === 'input' ? entityId : transactionEntity.id;
        const toId = edge.direction === 'input' ? transactionEntity.id : entityId;
        const relation = `${edge.direction === 'input' ? 'Вход' : 'Выход'} #${edge.index}${edge.amount !== null ? ` · ${edge.amount} ${chain}` : ''}`;
        const source = `wallet-history:${chain}`;
        await tx.entityRelation.upsert({
          where: { fromId_toId_relation_source: { fromId, toId, relation, source } },
          create: { fromId, toId, relation, source, confidence: 1 },
          update: {},
        });
      }
      return { transactionEntityId: transactionEntity.id, participants: participantIds.size, edges: graph.edges.length, omitted: graph.omitted };
    }, { timeout: 30_000 });
    try {
      if (this.events?.server) this.events.emitToRoom(`investigation:${investigationId}`, 'board.updated', { investigationId, reason: 'wallet.transaction', at: Date.now() });
    } catch (error) {
      this.logger.warn(`Не удалось отправить событие доски: ${error instanceof Error ? error.message : String(error)}`);
    }
    return result;
  }
}
