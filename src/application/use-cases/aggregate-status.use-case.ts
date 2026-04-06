import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  PAYMENT_REPOSITORY_PORT,
  PaymentRepositoryPort,
} from '../../domain/ports/payment.repository.port';
import {
  FRAUD_RESULT_REPOSITORY_PORT,
  FraudResultRepositoryPort,
} from '../../domain/ports/fraud-result.repository.port';
import {
  LEDGER_REPOSITORY_PORT,
  LedgerRepositoryPort,
} from '../../domain/ports/ledger.repository.port';
import { UNIT_OF_WORK, UnitOfWork } from '../../domain/ports/unit-of-work.port';
import { OutboxEvent } from '../../domain/entities/outbox-event.entity';
import { v4 as uuidv4 } from 'uuid';
import { topic } from '../../domain/topics';

export interface AggregateStatusInput {
  paymentId: string;
  country: string;
  source: 'fraud' | 'ledger';
}

@Injectable()
export class AggregateStatusUseCase {
  private readonly logger = new Logger(AggregateStatusUseCase.name);

  constructor(
    @Inject(PAYMENT_REPOSITORY_PORT)
    private readonly paymentRepo: PaymentRepositoryPort,
    @Inject(FRAUD_RESULT_REPOSITORY_PORT)
    private readonly fraudResultRepo: FraudResultRepositoryPort,
    @Inject(LEDGER_REPOSITORY_PORT)
    private readonly ledgerRepo: LedgerRepositoryPort,
    @Inject(UNIT_OF_WORK)
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(input: AggregateStatusInput): Promise<void> {
    const fraudCompleted = await this.fraudResultRepo.existsByPaymentId(input.paymentId);
    const ledgerCompleted = await this.ledgerRepo.existsByPaymentId(input.paymentId);

    if (!fraudCompleted || !ledgerCompleted) {
      this.logger.log(
        `Waiting for both consumers. fraud=${fraudCompleted}, ledger=${ledgerCompleted} for payment ${input.paymentId}`,
      );
      return;
    }

    const payment = await this.paymentRepo.findById(input.paymentId);
    if (!payment) {
      this.logger.warn(`Payment ${input.paymentId} not found`);
      return;
    }

    if (payment.status !== 'pending') {
      this.logger.log(`Payment ${input.paymentId} already in terminal state: ${payment.status}`);
      return;
    }

    const outboxEvent = OutboxEvent.create({
      aggregateId: input.paymentId,
      topic: topic('PAYMENT_SETTLED', input.country),
      payload: {
        eventId: uuidv4(),
        paymentId: input.paymentId,
        country: input.country,
        settledAt: new Date().toISOString(),
      },
    });

    await this.unitOfWork.start();
    try {
      const paymentRepo = this.unitOfWork.getPaymentRepository();
      const outboxRepo = this.unitOfWork.getOutboxRepository();

      await paymentRepo.updateStatus(input.paymentId, 'settled');
      await outboxRepo.save(outboxEvent);

      await this.unitOfWork.commit();
    } catch (error) {
      await this.unitOfWork.rollback();
      throw error;
    }
    this.logger.log(`Payment ${input.paymentId} marked as settled`);
  }
}
