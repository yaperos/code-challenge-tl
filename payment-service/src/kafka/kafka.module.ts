import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Payment } from '../entities/index.js';
import { FraudModule } from '../fraud/fraud.module.js';
import { LedgerModule } from '../ledger/ledger.module.js';
import { NotifyModule } from '../notify/notify.module.js';
import { KafkaConsumerService } from './kafka-consumer.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Payment]),
    FraudModule,
    LedgerModule,
    NotifyModule,
  ],
  providers: [KafkaConsumerService],
})
export class KafkaModule {}
