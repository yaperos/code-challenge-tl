export interface DebitWalletCommand {
  sagaId: string;    // idempotency key del paso
  walletId: string;
  amount: string;    // centavos (ver money.helper)
  currency: string;  // ISO 4217
}
