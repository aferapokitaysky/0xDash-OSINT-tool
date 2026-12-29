import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { validateEnv } from './config/env.validation';
import { PrismaModule } from './modules/prisma/prisma.module';
import { CommonModule } from './common/common.module';
import { AuthModule } from './modules/auth/auth.module';
import { EntitiesModule } from './modules/entities/entities.module';
import { InvestigationsModule } from './modules/investigations/investigations.module';
import { ProvidersModule } from './modules/providers/providers.module';
import { EventsModule } from './modules/events/events.module';
import { HealthModule } from './modules/health/health.module';
import { EvidenceModule } from './modules/evidence/evidence.module';
import { ActivityModule } from './modules/activity/activity.module';
import { WatchlistsModule } from './modules/watchlists/watchlists.module';
import { SearchModule } from './modules/search/search.module';
import { PlaybooksModule } from './modules/playbooks/playbooks.module';
import { AiModule } from './modules/ai/ai.module';
import { WalletMonitorModule } from './modules/wallet-monitor/wallet-monitor.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        connection: {
          url: configService.get('REDIS_URL') || 'redis://localhost:6379',
        },
      }),
      inject: [ConfigService],
    }),
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        throttlers: [
          {
            ttl: (configService.get<number>('RATE_LIMIT_TTL') || 60) * 1000,
            limit: configService.get<number>('RATE_LIMIT_MAX') || 120,
          },
        ],
      }),
      inject: [ConfigService],
    }),
    PrismaModule,
    CommonModule,
    AuthModule,
    EntitiesModule,
    InvestigationsModule,
    ProvidersModule,
    EventsModule,
    HealthModule,
    EvidenceModule,
    ActivityModule,
    WatchlistsModule,
    SearchModule,
    PlaybooksModule,
    AiModule,
    WalletMonitorModule,
  ],
  controllers: [],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
