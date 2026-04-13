export interface DebitSucceededEvent {
  sagaId: string;
  walletId: string;
  amount: string;
  balanceAfter: string;
}
