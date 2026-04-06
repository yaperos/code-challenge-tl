import { Inject, Injectable } from "@nestjs/common";
import { OutboxEvent } from "../../domain/entities/outbox-event.entity";
import { Payment } from "../../domain/entities/payment.entity";
import { UNIT_OF_WORK, UnitOfWork } from "../../domain/ports/unit-of-work.port";
import { topic } from "../../domain/topics";
import { CountryCode } from "../../domain/value-objects/country-code.vo";
import { Money } from "../../domain/value-objects/money.vo";

export interface CreatePaymentInput {
  amount: number;
  currency: string;
  country: string;
}

export interface CreatePaymentOutput {
  paymentId: string;
  status: string;
  createdAt: Date;
}

@Injectable()
export class CreatePaymentUseCase {
  constructor(
    @Inject(UNIT_OF_WORK)
    private readonly unitOfWork: UnitOfWork,
  ) { }

  async execute(input: CreatePaymentInput): Promise<CreatePaymentOutput> {
    const money = Money.of(input.amount, input.currency);
    const country = CountryCode.of(input.country);

    const payment = Payment.create({ amount: money, country });

    const outboxEvent = OutboxEvent.create({
      aggregateId: payment.id,
      topic: topic("PAYMENT_CREATED", country.value),
      payload: {
        eventId: undefined as unknown,
        paymentId: payment.id,
        amount: money.amount,
        currency: money.currency,
        country: country.value,
        createdAt: payment.createdAt.toISOString(),
      },
    });

    (outboxEvent.payload as Record<string, unknown>).eventId = outboxEvent.id;

    await this.unitOfWork.start();
    try {
      const paymentRepo = this.unitOfWork.getPaymentRepository();
      const outboxRepo = this.unitOfWork.getOutboxRepository();

      await paymentRepo.save(payment);
      await outboxRepo.save(outboxEvent);

      await this.unitOfWork.commit();
    } catch (error) {
      await this.unitOfWork.rollback();
      throw error;
    }

    return {
      paymentId: payment.id,
      status: payment.status,
      createdAt: payment.createdAt,
    };
  }
}
