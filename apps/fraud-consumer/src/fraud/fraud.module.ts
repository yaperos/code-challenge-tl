import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  DatabaseModule,
  DeadLetterEventEntity,
  PaymentProcessingStepEntity,
  ProcessedEventEntity,
} from '@app/database';
import { KafkaModule } from '@app/kafka';
import { PaymentsDomainModule } from '@app/payments-domain';
import { FraudConsumerService } from './services/fraud-consumer.service';

@Module({
  imports: [
    DatabaseModule,
    KafkaModule,
    PaymentsDomainModule,
    TypeOrmModule.forFeature([
      PaymentProcessingStepEntity,
      ProcessedEventEntity,
      DeadLetterEventEntity,
    ]),
  ],
  providers: [FraudConsumerService],
})
export class FraudModule {}