import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryRunner, Repository } from 'typeorm';
import { ConsumerAckRepositoryPort } from '../../../domain/ports/consumer-ack.repository.port';
import { ConsumerAckOrmEntity } from '../entities/consumer-ack.orm-entity';

@Injectable()
export class ConsumerAckTypeOrmRepository implements ConsumerAckRepositoryPort {
  private queryRunner?: QueryRunner;

  constructor(
    @InjectRepository(ConsumerAckOrmEntity)
    private readonly repo: Repository<ConsumerAckOrmEntity>,
  ) {}

  withQueryRunner(qr: QueryRunner): ConsumerAckTypeOrmRepository {
    const instance = new ConsumerAckTypeOrmRepository(this.repo);
    instance.queryRunner = qr;
    return instance;
  }

  async exists(eventId: string, consumerName: string): Promise<boolean> {
    const count = await this.repo.countBy({ eventId, consumerName });
    return count > 0;
  }

  async save(eventId: string, consumerName: string): Promise<void> {
    if (this.queryRunner) {
      await this.queryRunner.manager.save(ConsumerAckOrmEntity, { eventId, consumerName });
    } else {
      await this.repo.save({ eventId, consumerName });
    }
  }
}
