export interface DebitFailedEvent {
  sagaId: string;
  walletId: string;
  reason: string;   // 'INSUFFICIENT_FUNDS' | 'WALLET_LOCKED' | 'CONFLICT'
}
