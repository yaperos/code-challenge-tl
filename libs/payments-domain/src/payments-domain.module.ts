import { Global, Module } from '@nestjs/common';
import { DatabaseModule } from '@app/database';
import { PaymentStatusAggregatorService } from './services/payment-status-aggregator.service';

@Global()
@Module({
  imports: [DatabaseModule],
  providers: [PaymentStatusAggregatorService],
  exports: [PaymentStatusAggregatorService],
})
export class PaymentsDomainModule {}