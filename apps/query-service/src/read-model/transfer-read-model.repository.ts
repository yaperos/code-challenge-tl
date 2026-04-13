import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TransferReadModelEntity } from './transfer-read-model.entity';

@Injectable()
export class TransferReadModelRepository {
  constructor(
    @InjectRepository(TransferReadModelEntity)
    private readonly repo: Repository<TransferReadModelEntity>,
  ) {}

  async upsert(entity: TransferReadModelEntity): Promise<void> {
    await this.repo.upsert(entity, ['sagaId']);
  }

  async findBySagaId(sagaId: string): Promise<TransferReadModelEntity | null> {
    return this.repo.findOneBy({ sagaId });
  }
}
