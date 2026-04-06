import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryRunner, Repository } from 'typeorm';
import { FraudResultRepositoryPort } from '../../../domain/ports/fraud-result.repository.port';
import { FraudResult } from '../../../domain/entities/fraud-result.entity';
import { FraudResultOrmEntity } from '../entities/fraud-result.orm-entity';

@Injectable()
export class FraudResultTypeOrmRepository implements FraudResultRepositoryPort {
  private queryRunner?: QueryRunner;

  constructor(
    @InjectRepository(FraudResultOrmEntity)
    private readonly repo: Repository<FraudResultOrmEntity>,
  ) {}

  withQueryRunner(qr: QueryRunner): FraudResultTypeOrmRepository {
    const instance = new FraudResultTypeOrmRepository(this.repo);
    instance.queryRunner = qr;
    return instance;
  }

  async save(result: FraudResult): Promise<void> {
    const entity: FraudResultOrmEntity = {
      id: result.id,
      paymentId: result.paymentId,
      riskScore: result.riskScore,
      approved: result.approved,
      evaluatedAt: result.evaluatedAt,
    };

    if (this.queryRunner) {
      await this.queryRunner.manager.save(FraudResultOrmEntity, entity);
    } else {
      await this.repo.save(entity);
    }
  }

  async existsByPaymentId(paymentId: string): Promise<boolean> {
    const count = await this.repo.countBy({ paymentId });
    return count > 0;
  }

  async findByPaymentId(paymentId: string): Promise<FraudResult | null> {
    const entity = await this.repo.findOneBy({ paymentId });
    if (!entity) return null;

    return FraudResult.create({
      paymentId: entity.paymentId,
      riskScore: entity.riskScore,
      approved: entity.approved,
    });
  }
}
