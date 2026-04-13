import { toCents, fromCents, addMoney, subtractMoney, isPositive } from './money.helper';

describe('money.helper', () => {
  describe('toCents', () => {
    it('convierte decimal a centavos', () => {
      expect(toCents(10.5)).toBe(1050n);
    });

    it('redondea correctamente valores con más de 2 decimales', () => {
      expect(toCents(10.005)).toBe(1001n);
    });

    it('maneja enteros', () => {
      expect(toCents(100)).toBe(10000n);
    });
  });

  describe('fromCents', () => {
    it('convierte centavos a decimal', () => {
      expect(fromCents(1050n)).toBe(10.5);
    });

    it('es la inversa de toCents para valores estándar', () => {
      expect(fromCents(toCents(25.99))).toBe(25.99);
    });
  });

  describe('addMoney', () => {
    it('suma correctamente', () => {
      expect(addMoney(1000n, 500n)).toBe(1500n);
    });

    it('suma cero sin cambio', () => {
      expect(addMoney(1000n, 0n)).toBe(1000n);
    });
  });

  describe('subtractMoney', () => {
    it('resta correctamente', () => {
      expect(subtractMoney(1000n, 300n)).toBe(700n);
    });

    it('lanza INSUFFICIENT_FUNDS cuando el monto supera el balance', () => {
      expect(() => subtractMoney(500n, 600n)).toThrow('INSUFFICIENT_FUNDS');
    });

    it('lanza INSUFFICIENT_FUNDS con balance cero', () => {
      expect(() => subtractMoney(0n, 1n)).toThrow('INSUFFICIENT_FUNDS');
    });

    it('permite restar el balance completo', () => {
      expect(subtractMoney(1000n, 1000n)).toBe(0n);
    });
  });

  describe('isPositive', () => {
    it('retorna true para montos positivos', () => {
      expect(isPositive(1n)).toBe(true);
    });

    it('retorna false para cero', () => {
      expect(isPositive(0n)).toBe(false);
    });
  });
});
