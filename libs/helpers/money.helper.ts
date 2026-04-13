// Aritmética monetaria en bigint (centavos). $10.50 → 1050n
// MONEY_SUBUNIT_FACTOR controla la subdivisión — defecto 100 (centavos).

const SUBUNIT_FACTOR = BigInt(process.env.MONEY_SUBUNIT_FACTOR ?? '100');

export function toCents(amount: number): bigint {
  return BigInt(Math.round(amount * Number(SUBUNIT_FACTOR)));
}

export function fromCents(cents: bigint): number {
  return Number(cents) / Number(SUBUNIT_FACTOR);
}

export function addMoney(a: bigint, b: bigint): bigint {
  return a + b;
}

export function subtractMoney(a: bigint, b: bigint): bigint {
  if (b > a) throw new Error('INSUFFICIENT_FUNDS');
  return a - b;
}

export function isPositive(amount: bigint): boolean {
  return amount > 0n;
}
