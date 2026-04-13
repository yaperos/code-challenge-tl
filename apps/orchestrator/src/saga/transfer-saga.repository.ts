import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TransferSagaEntity } from './transfer-saga.entity';
import { SagaState } from './transfer-saga.states';

@Injectable()
export class TransferSagaRepository {
  constructor(
    @InjectRepository(TransferSagaEntity)
    private readonly repo: Repository<TransferSagaEntity>,
  ) {}

  async save(saga: TransferSagaEntity): Promise<TransferSagaEntity> {
    return this.repo.save(saga);
  }

  async findById(id: string): Promise<TransferSagaEntity | null> {
    return this.repo.findOneBy({ id });
  }

  async findByIdempotencyKey(key: string): Promise<TransferSagaEntity | null> {
    return this.repo.findOneBy({ idempotencyKey: key });
  }

  /**
   * Transición atómica de estado. Incluye expectedState y version en el WHERE
   * para que dos eventos concurrentes del mismo saga no transicionen dos veces.
   * Retorna true si la fila fue actualizada, false si otro proceso se adelantó.
   */
  async transitionState(
    id: string,
    expectedState: SagaState,
    nextState: SagaState,
    version: number,
    extra: Partial<TransferSagaEntity> = {},
  ): Promise<boolean> {
    const result = await this.repo
      .createQueryBuilder()
      .update(TransferSagaEntity)
      .set({ state: nextState, ...extra })
      .where('id = :id AND state = :expectedState AND version = :version', {
        id,
        expectedState,
        version,
      })
      .execute();

    return (result.affected ?? 0) > 0;
  }
}
