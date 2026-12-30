import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { fetchTronPage } from './tron-history';
import { fetchBitcoinPage } from './bitcoin-history';
import { fetchEvmPage, supportsBlockscout } from './evm-history';
import { fetchSolanaPage } from './solana-history';
import { fetchHeliusPage } from './helius-history';
import { fetchExplorerPage } from './avalanche-history';
import { fetchTonPage } from './ton-history';
import { fetchRoutescanEthereumPage, EthereumHistoryStream } from './routescan-ethereum-history';
import { fetchBlockbookPage } from './blockbook-history';
import { EventsGateway } from '../events/events.gateway';
import { AccessControlService } from '../../common/access-control.service';
import { Role, WsEvent } from '@osint/types';

@Injectable()
@Processor('wallet-monitor', { concurrency: 1 })
export class WalletMonitorProcessor extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(WalletMonitorProcessor.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessControlService,
    @InjectQueue('wallet-monitor') private readonly queue: Queue,
    private readonly events: EventsGateway,
  ) { super(); }

  async onModuleInit() {
    await this.queue.add('schedule', {}, { repeat: { every: 60_000 }, jobId: 'wallet-schedule', removeOnComplete: true, removeOnFail: 100 });
    await this.enqueueActive();
  }

  private async enqueueActive() {
    const monitors = await this.prisma.walletMonitor.findMany({ where: { active: true }, select: { id: true } });
    for (const monitor of monitors) {
      await this.queue.add('sync', { monitorId: monitor.id }, { jobId: `wallet-${monitor.id}`, removeOnComplete: true, removeOnFail: true });
    }
  }

  async process(job: Job<{ monitorId?: string }>): Promise<void> {
    if (job.name === 'schedule') { await this.enqueueActive(); return; }
    if (job.name !== 'sync' || !job.data.monitorId) return;
    const id = job.data.monitorId;
    let scanGuard: { ownerId: string; scanUntil: Date; cursor: string | null; stream: string } | null = null;
    try {
      for (let page = 0; page < 5; page++) {
        const current = await this.prisma.walletMonitor.findUnique({ where: { id } });
        if (!current?.active) return;
        const [owner, link] = await Promise.all([
          this.prisma.user.findUnique({ where: { id: current.ownerId }, select: { id: true, email: true, displayName: true, isActive: true, role: true, twoFactorEnabled: true } }),
          this.prisma.investigationEntity.findUnique({ where: { investigationId_entityId: { investigationId: current.investigationId, entityId: current.entityId } }, select: { id: true } }),
        ]);
        const hasAccess = Boolean(
          owner?.isActive &&
          link &&
          (await this.access.canAccessInvestigation(
            { id: owner.id, email: owner.email, displayName: owner.displayName, role: owner.role as Role, twoFactorEnabled: owner.twoFactorEnabled },
            current.investigationId,
          )),
        );
        if (!hasAccess) {
          await this.prisma.walletMonitor.updateMany({ where: { id }, data: { active: false, status: 'PAUSED', error: 'Доступ к расследованию или кошельку утрачен' } });
          return;
        }
        if (!['TRX', 'BTC', 'LTC', 'DASH', 'DOGE', 'BCH', 'SOL', 'TON', 'AVAX', 'BNB'].includes(current.chain) && !supportsBlockscout(current.chain)) throw new Error('Сеть не поддерживается');
        const until = current.scanUntil ?? new Date();
        const since = current.scanUntil ? current.scanSince : current.backfillDone && current.lastCheckedAt
          ? new Date(Math.max(0, current.lastCheckedAt.getTime() - 7_200_000)) : null;
        const started = await this.prisma.walletMonitor.updateMany({
          where: { id, active: true, ownerId: current.ownerId, status: current.status, cursor: current.cursor, stream: current.stream, scanUntil: current.scanUntil },
          data: { scanSince: since, scanUntil: until, status: 'SYNCING', error: null },
        });
        if (!started.count) return;
        const pageGuard = { ownerId: current.ownerId, scanUntil: until, cursor: current.cursor, stream: current.stream };
        scanGuard = pageGuard;
        const routescanEthereum = current.chain === 'ETH' && current.historyProvider === 'routescan';
        const streams: EthereumHistoryStream[] = ['BTC', 'LTC', 'DASH', 'DOGE', 'BCH', 'SOL', 'TON'].includes(current.chain)
          ? ['native'] : routescanEthereum ? ['native', 'token', 'nft', 'multiToken', 'internal']
          : supportsBlockscout(current.chain) ? ['native', 'token', 'internal'] : ['native', 'token'];
        if (!streams.includes(current.stream as EthereumHistoryStream)) throw new Error('Некорректный поток истории кошелька');
        const stream = current.stream as EthereumHistoryStream;
        if (current.chain === 'TON' && !process.env.TONCENTER_API_KEY) await new Promise((resolve) => setTimeout(resolve, 1100));
        const result = current.chain === 'BTC' || current.chain === 'LTC'
          ? await fetchBitcoinPage(current.address, current.cursor, since, until, current.chain)
          : current.chain === 'DASH' || current.chain === 'DOGE' || current.chain === 'BCH' ? await fetchBlockbookPage(current.chain, current.address, current.cursor, since, until)
          : current.chain === 'SOL' ? (current.cursor?.startsWith('helius:') || (!current.cursor && process.env.HELIUS_API_KEY?.trim())
            ? await fetchHeliusPage(current.address, current.cursor, since, until)
            : await fetchSolanaPage(current.address, current.cursor, since, until))
          : current.chain === 'TON' ? await fetchTonPage(current.address, current.cursor, since, until)
          : routescanEthereum ? await fetchRoutescanEthereumPage(current.address, stream, current.cursor, since, until)
          : current.chain === 'AVAX' || current.chain === 'BNB' ? await fetchExplorerPage(current.chain, current.address, stream === 'token' ? 'token' : 'native', current.cursor, since, until)
          : current.chain === 'TRX' ? await fetchTronPage(current.address, stream === 'token' ? 'token' : 'native', current.cursor, since, until)
          : await fetchEvmPage(current.chain, current.address, stream === 'internal' ? 'internal' : stream === 'token' ? 'token' : 'native', current.cursor, since, until);
        const nextIndex = streams.indexOf(stream) + 1;
        const nextStream = result.nextCursor ? stream : streams[nextIndex] ?? 'native';
        const completed = !result.nextCursor && nextIndex >= streams.length;
        let stale = false;
        const alert = await this.prisma.$transaction(async (transaction) => {
          const updated = await transaction.walletMonitor.updateMany({ where: { id, active: true, status: 'SYNCING', ...pageGuard }, data: {
            cursor: result.nextCursor, stream: nextStream,
            ...(completed ? { backfillDone: true, lastCheckedAt: until, scanUntil: null, scanSince: null, status: 'ACTIVE', error: null } : { status: 'SYNCING' }),
          } });
          if (updated.count === 0) { stale = true; return null; }
          const inserted = await transaction.walletTransfer.createMany({
            data: result.records.map((record) => ({ monitorId: id, source: stream, externalId: record.externalId, occurredAt: record.timestamp, data: record.data as Prisma.InputJsonValue })),
            skipDuplicates: true,
          });
          if (current.chain === 'SOL' && (current.cursor?.startsWith('helius:') || (!current.cursor && process.env.HELIUS_API_KEY?.trim()))) {
            for (const record of result.records) {
              await transaction.walletTransfer.updateMany({
                where: { monitorId: id, source: stream, externalId: record.externalId },
                data: { data: record.data as Prisma.InputJsonValue },
              });
            }
          }
          if (!current.backfillDone || inserted.count === 0) return null;
          return transaction.alert.create({ data: {
            investigationId: current.investigationId, assigneeId: current.ownerId,
            title: `Новые транзакции ${current.chain}`,
            description: `Обнаружено новых записей: ${inserted.count}. Кошелёк: ${current.address}`,
            severity: 'INFO', payload: { monitorId: id, count: inserted.count, source: stream },
          } });
        }, { timeout: 25_000 });
        scanGuard = null;
        if (stale) return;
        if (alert && this.events.server) {
          try {
            this.events.emitToRoom(`investigation:${current.investigationId}`, WsEvent.AlertCreated, {
              alertId: alert.id, investigationId: current.investigationId, severity: 'INFO', title: alert.title,
            });
          } catch (error) {
            this.logger.warn(`Не удалось отправить событие мониторинга: ${error instanceof Error ? error.message : String(error)}`);
          }
        }
        if (completed) return;
      }
      const continuationA = `wallet-cont-a-${id}`;
      const continuationB = `wallet-cont-b-${id}`;
      await this.queue.add('sync', { monitorId: id }, {
        jobId: job.id === continuationA ? continuationB : continuationA,
        delay: 5_000,
        removeOnComplete: true,
        removeOnFail: true,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Неизвестная ошибка';
      this.logger.warn(`Не удалось синхронизировать кошелёк ${id}: ${message}`);
      if (scanGuard) await this.prisma.walletMonitor.updateMany({ where: { id, active: true, status: 'SYNCING', ...scanGuard }, data: { status: 'ERROR', error: message.slice(0, 1000) } });
      throw error;
    }
  }
}
