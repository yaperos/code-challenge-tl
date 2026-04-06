export class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = this.constructor.name;
  }
}

export class InvalidAmountError extends DomainError {
  constructor(amount: number) {
    super(`Invalid amount: ${amount}. Amount must be greater than zero.`);
  }
}

export class InvalidCurrencyError extends DomainError {
  constructor(currency: string) {
    super(`Invalid currency: ${currency}. Supported: PEN, BRL, MXN, CLP, COP, USD.`);
  }
}

export class InvalidCountryCodeError extends DomainError {
  constructor(code: string) {
    super(`Invalid country code: ${code}. Must be a valid ISO 3166-1 alpha-2 code.`);
  }
}

export class InvalidStatusTransitionError extends DomainError {
  constructor(from: string, to: string) {
    super(`Invalid status transition from '${from}' to '${to}'.`);
  }
}

export class PaymentNotFoundError extends DomainError {
  constructor(id: string) {
    super(`Payment not found: ${id}`);
  }
}
