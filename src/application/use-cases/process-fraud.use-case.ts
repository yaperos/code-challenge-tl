import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CONSUMER_ACK_REPOSITORY_PORT,
  ConsumerAckRepositoryPort,
} from '../../domain/ports/consumer-ack.repository.port';
import { UNIT_OF_WORK, UnitOfWork } from '../../domain/ports/unit-of-work.port';
import { OutboxEvent } from '../../domain/entities/outbox-event.entity';
import { FraudResult } from '../../domain/entities/fraud-result.entity';
import { v4 as uuidv4 } from 'uuid';
import { topic } from '../../domain/topics';

export interface FraudEventInput {
  eventId: string;
  paymentId: string;
  amount: number;
  currency: string;
  country: string;
}

@Injectable()
export class ProcessFraudUseCase {
  private readonly logger = new Logger(ProcessFraudUseCase.name);

  constructor(
    @Inject(CONSUMER_ACK_REPOSITORY_PORT)
    private readonly consumerAckRepo: ConsumerAckRepositoryPort,
    @Inject(UNIT_OF_WORK)
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(input: FraudEventInput): Promise<void> {
    //throw new Error("Simulated failure");
    const alreadyProcessed = await this.consumerAckRepo.exists(
      input.eventId,
      "fraud",
    );
    if (alreadyProcessed) {
      this.logger.log(
        `Event ${input.eventId} already processed by fraud consumer, skipping`,
      );
      return;
    }

    const { riskScore, approved } = this.evaluateRisk(
      input.amount,
      input.country,
    );

    const outboxEvent = OutboxEvent.create({
      aggregateId: input.paymentId,
      topic: topic('FRAUD_COMPLETED', input.country),
      payload: {
        eventId: uuidv4(),
        paymentId: input.paymentId,
        country: input.country,
        riskScore,
        approved,
        evaluatedAt: new Date().toISOString(),
      },
    });

    const fraudResult = FraudResult.create({
      paymentId: input.paymentId,
      riskScore,
      approved,
    });

    await this.unitOfWork.start();
    try {
      const ackRepo = this.unitOfWork.getConsumerAckRepository();
      const outboxRepo = this.unitOfWork.getOutboxRepository();
      const fraudResultRepo = this.unitOfWork.getFraudResultRepository();

      await ackRepo.save(input.eventId, 'fraud');
      await fraudResultRepo.save(fraudResult);
      await outboxRepo.save(outboxEvent);

      await this.unitOfWork.commit();
    } catch (error) {
      await this.unitOfWork.rollback();
      throw error;
    }

    this.logger.log(
      `Fraud evaluation for payment ${input.paymentId}: risk=${riskScore}, approved=${approved}`,
    );
  }

  private evaluateRisk(
    amount: number,
    country: string,
  ): { riskScore: string; approved: boolean } {
    if (amount > 10000) {
      return { riskScore: "high", approved: false };
    }
    if (["PE", "MX", "BR"].includes(country) && amount > 5000) {
      return { riskScore: "medium", approved: true };
    }
    return { riskScore: "low", approved: true };
  }
}
