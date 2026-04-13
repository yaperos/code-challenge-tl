export interface CreditFailedEvent {
  sagaId: string;
  walletId: string;
  reason: string;
}
