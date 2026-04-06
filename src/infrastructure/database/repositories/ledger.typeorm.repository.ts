import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryRunner, Repository } from 'typeorm';
import { LedgerRepositoryPort } from '../../../domain/ports/ledger.repository.port';
import { LedgerEntry } from '../../../domain/entities/ledger-entry.entity';
import { LedgerEntryOrmEntity } from '../entities/ledger-entry.orm-entity';
import { Money } from '../../../domain/value-objects/money.vo';

@Injectable()
export class LedgerTypeOrmRepository implements LedgerRepositoryPort {
  private queryRunner?: QueryRunner;

  constructor(
    @InjectRepository(LedgerEntryOrmEntity)
    private readonly repo: Repository<LedgerEntryOrmEntity>,
  ) {}

  withQueryRunner(qr: QueryRunner): LedgerTypeOrmRepository {
    const instance = new LedgerTypeOrmRepository(this.repo);
    instance.queryRunner = qr;
    return instance;
  }

  async savePair(entries: [LedgerEntry, LedgerEntry]): Promise<void> {
    const ormEntries = entries.map((entry) => ({
      id: entry.id,
      paymentId: entry.paymentId,
      debitAccount: entry.debitAccount,
      creditAccount: entry.creditAccount,
      amount: entry.amount.amount,
      currency: entry.amount.currency,
      createdAt: entry.createdAt,
    }));
    if (this.queryRunner) {
      await this.queryRunner.manager.save(LedgerEntryOrmEntity, ormEntries);
    } else {
      await this.repo.save(ormEntries);
    }
  }

  async existsByPaymentId(paymentId: string): Promise<boolean> {
    const count = await this.repo.countBy({ paymentId });
    return count > 0;
  }

  async findByPaymentId(paymentId: string): Promise<LedgerEntry[]> {
    const entities = await this.repo.findBy({ paymentId });
    return entities.map(
      (e) =>
        ({
          id: e.id,
          paymentId: e.paymentId,
          debitAccount: e.debitAccount,
          creditAccount: e.creditAccount,
          amount: Money.of(Number(e.amount), e.currency),
          createdAt: e.createdAt,
        }) as unknown as LedgerEntry,
    );
  }
}
