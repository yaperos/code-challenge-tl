import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryRunner, Repository } from 'typeorm';
import { OutboxEvent } from '../../../domain/entities/outbox-event.entity';
import { OutboxRepositoryPort } from '../../../domain/ports/outbox.repository.port';
import { OutboxEventOrmEntity } from '../entities/outbox-event.orm-entity';

@Injectable()
export class OutboxTypeOrmRepository implements OutboxRepositoryPort {
  private queryRunner?: QueryRunner;

  constructor(
    @InjectRepository(OutboxEventOrmEntity)
    private readonly repo: Repository<OutboxEventOrmEntity>,
  ) { }

  withQueryRunner(qr: QueryRunner): OutboxTypeOrmRepository {
    const instance = new OutboxTypeOrmRepository(this.repo);
    instance.queryRunner = qr;
    return instance;
  }

  async save(event: OutboxEvent): Promise<void> {
    const entity: OutboxEventOrmEntity = {
      id: event.id,
      aggregateId: event.aggregateId,
      topic: event.topic,
      payload: event.payload,
      published: event.published,
      createdAt: event.createdAt,
    };

    if (this.queryRunner) {
      await this.queryRunner.manager.save(OutboxEventOrmEntity, entity);
    } else {
      await this.repo.save(entity);
    }
  }

  async findUnpublished(batchSize: number): Promise<OutboxEvent[]> {
    const entities = await this.repo.find({
      where: { published: false },
      order: { createdAt: 'ASC' },
      take: batchSize,
    });

    return entities.map((e) =>
      OutboxEvent.reconstitute({
        id: e.id,
        aggregateId: e.aggregateId,
        topic: e.topic,
        payload: e.payload,
        published: e.published,
        createdAt: e.createdAt,
      }),
    );
  }

  async markAsPublished(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.repo
      .createQueryBuilder()
      .update()
      .set({ published: true })
      .whereInIds(ids)
      .execute();
  }
}
