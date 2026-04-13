import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  DatabaseModule,
  PaymentProcessingStepEntity,
  ProcessedEventEntity,
} from '@app/database';
import { NotifyConsumerService } from './services/notify-consumer.service';

@Module({
  imports: [
    DatabaseModule,
    TypeOrmModule.forFeature([
      PaymentProcessingStepEntity,
      ProcessedEventEntity,
    ]),
  ],
  providers: [NotifyConsumerService],
})
export class NotifyModule {}