import { InvalidStatusTransitionError } from '../errors/domain.errors';

export type PaymentStatusValue = 'pending' | 'settled' | 'failed';

const VALID_TRANSITIONS: Record<PaymentStatusValue, PaymentStatusValue[]> = {
  pending: ['settled', 'failed'],
  settled: [],
  failed: [],
};

export class PaymentStatus {
  private constructor(public readonly value: PaymentStatusValue) {}

  static of(value: PaymentStatusValue): PaymentStatus {
    return new PaymentStatus(value);
  }

  static pending(): PaymentStatus {
    return new PaymentStatus('pending');
  }

  transitionTo(next: PaymentStatusValue): PaymentStatus {
    if (!VALID_TRANSITIONS[this.value].includes(next)) {
      throw new InvalidStatusTransitionError(this.value, next);
    }
    return new PaymentStatus(next);
  }

  isTerminal(): boolean {
    return this.value === 'settled' || this.value === 'failed';
  }
}
