import { v4 as uuidv4 } from 'uuid';
import { Money } from '../value-objects/money.vo';
import { CountryCode } from '../value-objects/country-code.vo';
import { PaymentStatus, PaymentStatusValue } from '../value-objects/payment-status.vo';

export interface CreatePaymentProps {
  amount: Money;
  country: CountryCode;
}

export class Payment {
  readonly id: string;
  readonly amount: Money;
  readonly country: CountryCode;
  private _status: PaymentStatus;
  readonly createdAt: Date;
  private _updatedAt: Date;

  private constructor(props: {
    id: string;
    amount: Money;
    country: CountryCode;
    status: PaymentStatus;
    createdAt: Date;
    updatedAt: Date;
  }) {
    this.id = props.id;
    this.amount = props.amount;
    this.country = props.country;
    this._status = props.status;
    this.createdAt = props.createdAt;
    this._updatedAt = props.updatedAt;
  }

  get status(): PaymentStatusValue {
    return this._status.value;
  }

  get updatedAt(): Date {
    return this._updatedAt;
  }

  static create(props: CreatePaymentProps): Payment {
    const now = new Date();
    return new Payment({
      id: uuidv4(),
      amount: props.amount,
      country: props.country,
      status: PaymentStatus.pending(),
      createdAt: now,
      updatedAt: now,
    });
  }

  static reconstitute(props: {
    id: string;
    amount: number;
    currency: string;
    country: string;
    status: PaymentStatusValue;
    createdAt: Date;
    updatedAt: Date;
  }): Payment {
    return new Payment({
      id: props.id,
      amount: Money.of(props.amount, props.currency),
      country: CountryCode.of(props.country),
      status: PaymentStatus.of(props.status),
      createdAt: props.createdAt,
      updatedAt: props.updatedAt,
    });
  }

  markAsSettled(): void {
    this._status = this._status.transitionTo('settled');
    this._updatedAt = new Date();
  }

  markAsFailed(): void {
    this._status = this._status.transitionTo('failed');
    this._updatedAt = new Date();
  }
}
