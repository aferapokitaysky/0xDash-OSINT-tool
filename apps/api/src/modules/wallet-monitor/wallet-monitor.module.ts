import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { WalletMonitorController } from './wallet-monitor.controller';
import { WalletMonitorService } from './wallet-monitor.service';
import { WalletMonitorProcessor } from './wallet-monitor.processor';

@Module({
  imports: [BullModule.registerQueue({ name: 'wallet-monitor' })],
  controllers: [WalletMonitorController],
  providers: [WalletMonitorService, WalletMonitorProcessor],
})
export class WalletMonitorModule {}
