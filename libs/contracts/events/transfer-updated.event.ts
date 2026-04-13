export interface TransferUpdatedEvent {
  sagaId: string;
  state: string;
  debitWalletId: string;
  creditWalletId: string;
  amount: string;
  currency: string;
  fxRate: number | null;
  receiptId: string | null;
  failureReason: string | null;
}
