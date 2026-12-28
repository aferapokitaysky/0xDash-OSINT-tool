import { Module } from '@nestjs/common';
import { InvestigationsService } from './investigations.service';
import { InvestigationsController } from './investigations.controller';
import { GraphService } from './graph.service';
import { GraphCorrelatorService } from './graph-correlator.service';
import { ProvidersModule } from '../providers/providers.module';
import { SearchModule } from '../search/search.module';

@Module({
  imports: [ProvidersModule, SearchModule],
  controllers: [InvestigationsController],
  providers: [InvestigationsService, GraphService, GraphCorrelatorService],
  exports: [InvestigationsService, GraphService, GraphCorrelatorService],
})
export class InvestigationsModule {}
