import { OutboxEvent } from '../entities/outbox-event.entity';

export const OUTBOX_REPOSITORY_PORT = Symbol('OutboxRepositoryPort');

export interface OutboxRepositoryPort {
  save(event: OutboxEvent): Promise<void>;
  findUnpublished(batchSize: number): Promise<OutboxEvent[]>;
  markAsPublished(ids: string[]): Promise<void>;
}
