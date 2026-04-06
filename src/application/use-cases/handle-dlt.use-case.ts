import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  PAYMENT_REPOSITORY_PORT,
  PaymentRepositoryPort,
} from '../../domain/ports/payment.repository.port';
import { UNIT_OF_WORK, UnitOfWork } from '../../domain/ports/unit-of-work.port';
import { OutboxEvent } from '../../domain/entities/outbox-event.entity';
import { v4 as uuidv4 } from 'uuid';
import { topic } from '../../domain/topics';

export interface DLTEventInput {
  originalEvent: Record<string, unknown>;
  error: string;
  retryCount: number;
  failedConsumer: string;
}

@Injectable()
export class HandleDLTUseCase {
  private readonly logger = new Logger(HandleDLTUseCase.name);

  constructor(
    @Inject(PAYMENT_REPOSITORY_PORT)
    private readonly paymentRepo: PaymentRepositoryPort,
    @Inject(UNIT_OF_WORK)
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(input: DLTEventInput): Promise<void> {
    const paymentId = input.originalEvent.paymentId as string;
    const country = input.originalEvent.country as string;
    if (!paymentId || !country) {
      this.logger.error('DLT event missing paymentId or country');
      return;
    }

    const payment = await this.paymentRepo.findById(paymentId);
    if (!payment) {
      this.logger.warn(`Payment ${paymentId} not found for DLT handling`);
      return;
    }

    if (payment.status !== 'pending') {
      this.logger.log(`Payment ${paymentId} already in terminal state: ${payment.status}`);
      return;
    }

    const outboxEvent = OutboxEvent.create({
      aggregateId: paymentId,
      topic: topic('PAYMENT_FAILED', country),
      payload: {
        eventId: uuidv4(),
        paymentId,
        reason: 'consumer_exhausted_retries',
        failedConsumer: input.failedConsumer,
        failedAt: new Date().toISOString(),
      },
    });

    await this.unitOfWork.start();
    try {
      const paymentRepo = this.unitOfWork.getPaymentRepository();
      const outboxRepo = this.unitOfWork.getOutboxRepository();

      await paymentRepo.updateStatus(paymentId, 'failed');
      await outboxRepo.save(outboxEvent);

      await this.unitOfWork.commit();
    } catch (error) {
      await this.unitOfWork.rollback();
      throw error;
    }

    this.logger.log(`Payment ${paymentId} marked as failed via DLT (consumer: ${input.failedConsumer})`);
  }
}
