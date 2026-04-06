import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';
import { PaymentRepositoryPort } from '../../../domain/ports/payment.repository.port';
import { Payment } from '../../../domain/entities/payment.entity';
import { PaymentStatusValue } from '../../../domain/value-objects/payment-status.vo';
import { PaymentOrmEntity } from '../entities/payment.orm-entity';

@Injectable()
export class PaymentTypeOrmRepository implements PaymentRepositoryPort {
  private queryRunner?: QueryRunner;

  constructor(
    @InjectRepository(PaymentOrmEntity)
    private readonly repo: Repository<PaymentOrmEntity>,
  ) {}

  withQueryRunner(qr: QueryRunner): PaymentTypeOrmRepository {
    const instance = new PaymentTypeOrmRepository(this.repo);
    instance.queryRunner = qr;
    return instance;
  }

  async save(payment: Payment): Promise<void> {
    const entity: PaymentOrmEntity = {
      id: payment.id,
      amount: payment.amount.amount,
      currency: payment.amount.currency,
      country: payment.country.value,
      status: payment.status,
      createdAt: payment.createdAt,
      updatedAt: payment.updatedAt,
    };

    if (this.queryRunner) {
      await this.queryRunner.manager.save(PaymentOrmEntity, entity);
    } else {
      await this.repo.save(entity);
    }
  }

  async findById(id: string): Promise<Payment | null> {
    const entity = await this.repo.findOneBy({ id });
    if (!entity) return null;

    return Payment.reconstitute({
      id: entity.id,
      amount: Number(entity.amount),
      currency: entity.currency,
      country: entity.country,
      status: entity.status as PaymentStatusValue,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    });
  }

  async updateStatus(id: string, status: PaymentStatusValue): Promise<void> {
    if (this.queryRunner) {
      await this.queryRunner.manager.update(PaymentOrmEntity, id, {
        status,
        updatedAt: new Date(),
      });
    } else {
      await this.repo.update(id, { status, updatedAt: new Date() });
    }
  }
}
