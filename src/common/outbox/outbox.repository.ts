import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { OutboxEventEntity } from './outbox.entity';

@Injectable()
export class OutboxRepository {
  async save(
    data: { topic: string; key: string; payload: Record<string, unknown> },
    manager: EntityManager,
  ): Promise<void> {
    const outboxEvent = manager.create(OutboxEventEntity, {
      topic: data.topic,
      partitionKey: data.key,
      payload: data.payload,
      status: 'PENDING',
    });
    await manager.save(OutboxEventEntity, outboxEvent);
  }
}
