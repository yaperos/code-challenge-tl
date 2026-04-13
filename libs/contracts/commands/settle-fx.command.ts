export interface SettleFxCommand {
  sagaId: string;
  fromCurrency: string;
  toCurrency: string;
  amount: string;
}
