import { Global, Module } from '@nestjs/common';
import { AccessControlService } from './access-control.service';
import { SystemSettingsService } from './system-settings.service';

@Global()
@Module({
  providers: [AccessControlService, SystemSettingsService],
  exports: [AccessControlService, SystemSettingsService],
})
export class CommonModule {}
