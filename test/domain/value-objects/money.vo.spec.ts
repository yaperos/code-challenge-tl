import { Money } from '../../../src/domain/value-objects/money.vo';
import { InvalidAmountError, InvalidCurrencyError } from '../../../src/domain/errors/domain.errors';

describe('Money', () => {
  it('should create valid Money', () => {
    const money = Money.of(100.5, 'PEN');
    expect(money.amount).toBe(100.5);
    expect(money.currency).toBe('PEN');
  });

  it('should throw InvalidAmountError for negative amount', () => {
    expect(() => Money.of(-1, 'PEN')).toThrow(InvalidAmountError);
  });

  it('should throw InvalidAmountError for zero amount', () => {
    expect(() => Money.of(0, 'PEN')).toThrow(InvalidAmountError);
  });

  it('should throw InvalidCurrencyError for unsupported currency', () => {
    expect(() => Money.of(100, 'INVALID')).toThrow(InvalidCurrencyError);
  });

  it.each(['PEN', 'BRL', 'MXN', 'CLP', 'COP', 'USD'])(
    'should accept %s currency',
    (currency) => {
      const money = Money.of(10, currency);
      expect(money.currency).toBe(currency);
    },
  );
});
