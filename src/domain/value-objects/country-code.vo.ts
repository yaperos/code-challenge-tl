import { InvalidCountryCodeError } from '../errors/domain.errors';

const VALID_COUNTRY_CODES = [
  'PE', 'BR', 'MX', 'CL', 'CO', 'US', 'AR', 'EC', 'BO', 'PY', 'UY', 'VE',
] as const;

export type CountryCodeValue = (typeof VALID_COUNTRY_CODES)[number];

export class CountryCode {
  private constructor(public readonly value: CountryCodeValue) {}

  static of(code: string): CountryCode {
    const upper = code.toUpperCase();
    if (!VALID_COUNTRY_CODES.includes(upper as CountryCodeValue)) {
      throw new InvalidCountryCodeError(code);
    }
    return new CountryCode(upper as CountryCodeValue);
  }
}
