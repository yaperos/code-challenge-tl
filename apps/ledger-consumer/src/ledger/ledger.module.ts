import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  DatabaseModule,
  LedgerEntryEntity,
  PaymentProcessingStepEntity,
  ProcessedEventEntity,
} from '@app/database';
import { PaymentsDomainModule } from '@app/payments-domain';
import { LedgerConsumerService } from './services/ledger-consumer.service';

@Module({
  imports: [
    DatabaseModule,
    PaymentsDomainModule,
    TypeOrmModule.forFeature([
      LedgerEntryEntity,
      PaymentProcessingStepEntity,
      ProcessedEventEntity,
    ]),
  ],
  providers: [LedgerConsumerService],
})
export class LedgerModule {}