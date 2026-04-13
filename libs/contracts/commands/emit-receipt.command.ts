export interface EmitReceiptCommand {
  sagaId: string;
  debitWalletId: string;
  creditWalletId: string;
  amount: string;
  currency: string;
  fxRate: number;
}
