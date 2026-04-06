import { CountryCode } from '../../../src/domain/value-objects/country-code.vo';
import { InvalidCountryCodeError } from '../../../src/domain/errors/domain.errors';

describe('CountryCode', () => {
  it('should create valid country code', () => {
    const code = CountryCode.of('PE');
    expect(code.value).toBe('PE');
  });

  it('should normalize to uppercase', () => {
    const code = CountryCode.of('pe');
    expect(code.value).toBe('PE');
  });

  it('should throw for invalid country code', () => {
    expect(() => CountryCode.of('XX')).toThrow(InvalidCountryCodeError);
  });

  it.each(['PE', 'BR', 'MX', 'CL', 'CO', 'US'])(
    'should accept %s',
    (code) => {
      expect(CountryCode.of(code).value).toBe(code);
    },
  );
});
