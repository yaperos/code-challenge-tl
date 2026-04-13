import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule, OutboxEventEntity } from '@app/database';
import { KafkaModule } from '@app/kafka';
import { OutboxRelayService } from './services/outbox-relay.service';

@Module({
  imports: [
    DatabaseModule,
    KafkaModule,
    TypeOrmModule.forFeature([OutboxEventEntity]),
  ],
  providers: [OutboxRelayService],
})
export class RelayModule {}