import { InvalidAmountError, InvalidCurrencyError } from '../errors/domain.errors';

const SUPPORTED_CURRENCIES = ['PEN', 'BRL', 'MXN', 'CLP', 'COP', 'USD'] as const;
export type Currency = (typeof SUPPORTED_CURRENCIES)[number];

export class Money {
  private constructor(
    public readonly amount: number,
    public readonly currency: Currency,
  ) {}

  static of(amount: number, currency: string): Money {
    if (amount <= 0) {
      throw new InvalidAmountError(amount);
    }
    if (!SUPPORTED_CURRENCIES.includes(currency as Currency)) {
      throw new InvalidCurrencyError(currency);
    }
    return new Money(amount, currency as Currency);
  }
}
