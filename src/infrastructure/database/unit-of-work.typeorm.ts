import { Injectable } from '@nestjs/common';
import { DataSource, QueryRunner } from 'typeorm';
import { UnitOfWork } from '../../domain/ports/unit-of-work.port';
import { PaymentRepositoryPort } from '../../domain/ports/payment.repository.port';
import { OutboxRepositoryPort } from '../../domain/ports/outbox.repository.port';
import { ConsumerAckRepositoryPort } from '../../domain/ports/consumer-ack.repository.port';
import { LedgerRepositoryPort } from '../../domain/ports/ledger.repository.port';
import { FraudResultRepositoryPort } from '../../domain/ports/fraud-result.repository.port';
import { PaymentTypeOrmRepository } from './repositories/payment.typeorm.repository';
import { OutboxTypeOrmRepository } from './repositories/outbox.typeorm.repository';
import { ConsumerAckTypeOrmRepository } from './repositories/consumer-ack.typeorm.repository';
import { LedgerTypeOrmRepository } from './repositories/ledger.typeorm.repository';
import { FraudResultTypeOrmRepository } from './repositories/fraud-result.typeorm.repository';

@Injectable()
export class TypeOrmUnitOfWork implements UnitOfWork {
  private queryRunner!: QueryRunner;

  constructor(
    private readonly dataSource: DataSource,
    private readonly paymentRepo: PaymentTypeOrmRepository,
    private readonly outboxRepo: OutboxTypeOrmRepository,
    private readonly consumerAckRepo: ConsumerAckTypeOrmRepository,
    private readonly ledgerRepo: LedgerTypeOrmRepository,
    private readonly fraudResultRepo: FraudResultTypeOrmRepository,
  ) {}

  async start(): Promise<void> {
    this.queryRunner = this.dataSource.createQueryRunner();
    await this.queryRunner.connect();
    await this.queryRunner.startTransaction();
  }

  async commit(): Promise<void> {
    await this.queryRunner.commitTransaction();
    await this.queryRunner.release();
  }

  async rollback(): Promise<void> {
    await this.queryRunner.rollbackTransaction();
    await this.queryRunner.release();
  }

  getPaymentRepository(): PaymentRepositoryPort {
    return this.paymentRepo.withQueryRunner(this.queryRunner);
  }

  getOutboxRepository(): OutboxRepositoryPort {
    return this.outboxRepo.withQueryRunner(this.queryRunner);
  }

  getConsumerAckRepository(): ConsumerAckRepositoryPort {
    return this.consumerAckRepo.withQueryRunner(this.queryRunner);
  }

  getLedgerRepository(): LedgerRepositoryPort {
    return this.ledgerRepo.withQueryRunner(this.queryRunner);
  }

  getFraudResultRepository(): FraudResultRepositoryPort {
    return this.fraudResultRepo.withQueryRunner(this.queryRunner);
  }
}
