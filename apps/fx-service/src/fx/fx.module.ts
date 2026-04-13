import { Module } from '@nestjs/common';
import { FxRateProvider } from './fx-rate.provider';
import { FxService } from './fx.service';

@Module({
  providers: [FxRateProvider, FxService],
  exports: [FxService],
})
export class FxModule {}
