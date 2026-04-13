export interface CreditSucceededEvent {
  sagaId: string;
  walletId: string;
  amount: string;
  balanceAfter: string;
}
