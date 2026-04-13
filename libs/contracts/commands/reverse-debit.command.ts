export interface ReverseDebitCommand {
  sagaId: string;
  walletId: string;
  amount: string;
  currency: string;
  reason: string; // requerido para auditoría
}
