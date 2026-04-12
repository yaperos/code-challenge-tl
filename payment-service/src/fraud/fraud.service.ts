import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Payment } from '../entities/index.js';
import { ConsumerAckStatus } from '../common/enums.js';
import { IdempotencyService } from '../common/idempotency.service.js';
import { PaymentCreatedEvent } from '../common/events.js';

const CONSUMER_NAME = 'FraudConsumer';

@Injectable()
export class FraudService {
  private readonly logger = new Logger(FraudService.name);

  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepo: Repository<Payment>,
    private readonly idempotencyService: IdempotencyService,
  ) {}

//proceso de eventos de fraude con lógica de puntuación de riesgo y manejo de idempotencia
  async processEvent(event: PaymentCreatedEvent): Promise<void> {
    const { eventId, paymentId } = event;

      // Validacion de idempotencia — si el evento ya fue procesado, se omite
    if (await this.idempotencyService.isAlreadyProcessed(eventId, CONSUMER_NAME)) {
      this.logger.warn(`Event ${eventId} already processed by ${CONSUMER_NAME}. Skipping.`);
      return;
    }

    const riskScore = this.calculateRiskScore(event);
    this.logger.log(`Payment ${paymentId}: risk score = ${riskScore}`);

    if (riskScore > 0.8) {
      throw new Error(`Payment ${paymentId} flagged as high-risk (score: ${riskScore})`);
    }

    await this.paymentRepo.update(paymentId, {
      fraudAck: ConsumerAckStatus.SUCCESS,
    });

    await this.idempotencyService.markAsProcessed(eventId, CONSUMER_NAME);

    this.logger.log(`Payment ${paymentId}: fraud check passed.`);
  }

  private calculateRiskScore(event: PaymentCreatedEvent): number {
    let score = 0;
    if (event.amount > 10000) score += 0.3;
    if (event.sourceCountry !== event.destinationCountry) score += 0.2;
    score += Math.random() * 0.1; // Simulated ML model jitter
    return Math.min(score, 1);
  }
}
