import { Payment } from '../entities/payment.entity';
import { PaymentStatusValue } from '../value-objects/payment-status.vo';

export const PAYMENT_REPOSITORY_PORT = Symbol('PaymentRepositoryPort');

export interface PaymentRepositoryPort {
  save(payment: Payment): Promise<void>;
  findById(id: string): Promise<Payment | null>;
  updateStatus(id: string, status: PaymentStatusValue): Promise<void>;
}
