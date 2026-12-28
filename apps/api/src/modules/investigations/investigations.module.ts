import { Module } from '@nestjs/common';
import { InvestigationsService } from './investigations.service';
import { InvestigationsController } from './investigations.controller';
import { GraphService } from './graph.service';
import { GraphCorrelatorService } from './graph-correlator.service';
import { CryptoTraceService } from './crypto-trace.service';
import { ProvidersModule } from '../providers/providers.module';
import { SearchModule } from '../search/search.module';

@Module({
  imports: [ProvidersModule, SearchModule],
  controllers: [InvestigationsController],
  providers: [InvestigationsService, GraphService, GraphCorrelatorService, CryptoTraceService],
  exports: [InvestigationsService, GraphService, GraphCorrelatorService, CryptoTraceService],
})
export class InvestigationsModule {}
