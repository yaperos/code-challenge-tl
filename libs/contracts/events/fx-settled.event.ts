export interface FxSettledEvent {
  sagaId: string;
  fromCurrency: string;
  toCurrency: string;
  rate: number;
  settledAt: string; // ISO 8601
}
