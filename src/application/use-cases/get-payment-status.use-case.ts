import { Inject, Injectable } from '@nestjs/common';
import { PaymentNotFoundError } from '../../domain/errors/domain.errors';
import {
  PAYMENT_REPOSITORY_PORT,
  PaymentRepositoryPort,
} from '../../domain/ports/payment.repository.port';

export interface GetPaymentStatusOutput {
  paymentId: string;
  status: string;
  amount: number;
  currency: string;
  country: string;
  createdAt: string;
  updatedAt: string;
}

@Injectable()
export class GetPaymentStatusUseCase {
  constructor(
    @Inject(PAYMENT_REPOSITORY_PORT)
    private readonly paymentRepo: PaymentRepositoryPort,
  ) { }

  async execute(paymentId: string): Promise<GetPaymentStatusOutput> {
    const payment = await this.paymentRepo.findById(paymentId);
    if (!payment) {
      throw new PaymentNotFoundError(paymentId);
    }

    return {
      paymentId: payment.id,
      status: payment.status,
      amount: payment.amount.amount,
      currency: payment.amount.currency,
      country: payment.country.value,
      createdAt: payment.createdAt.toISOString(),
      updatedAt: payment.updatedAt.toISOString(),
    };
  }
}
