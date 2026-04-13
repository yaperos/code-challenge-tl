import { Module, Global } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OutboxEventEntity } from './outbox/outbox.entity';
import { OutboxRepository } from './outbox/outbox.repository';
import { OutboxRelayService } from './outbox/outbox-relay.service';
import { ProcessedEventsRepository } from './idempotency/processed-events.repository';
import { KafkaModule } from '../kafka/kafka.module';

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([OutboxEventEntity]),
    KafkaModule,
  ],
  providers: [
    OutboxRepository,
    OutboxRelayService,
    ProcessedEventsRepository,
  ],
  exports: [
    OutboxRepository,
    OutboxRelayService,
    ProcessedEventsRepository,
  ],
})
export class CommonModule {}
