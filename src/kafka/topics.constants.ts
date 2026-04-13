export const TOPICS = {
  COMMANDS: {
    DEBIT_WALLET: 'yape.commands.v1.debit-wallet',
    CREDIT_WALLET: 'yape.commands.v1.credit-wallet',
    REVERSE_DEBIT: 'yape.commands.v1.reverse-debit',
    SETTLE_FX: 'yape.commands.v1.settle-fx',
    EMIT_RECEIPT: 'yape.commands.v1.emit-receipt',
  },
  EVENTS: {
    TRANSFER_REQUESTED: 'yape.events.v1.transfer-requested',
    WALLET_DEBITED: 'yape.events.v1.wallet-debited',
    WALLET_DEBIT_FAILED: 'yape.events.v1.wallet-debit-failed',
    WALLET_CREDITED: 'yape.events.v1.wallet-credited',
    WALLET_CREDIT_FAILED: 'yape.events.v1.wallet-credit-failed',
    REVERSE_DEBIT_COMPLETED: 'yape.events.v1.reverse-debit-completed',
    FX_SETTLED: 'yape.events.v1.fx-settled',
    FX_SETTLEMENT_FAILED: 'yape.events.v1.fx-settlement-failed',
    RECEIPT_EMITTED: 'yape.events.v1.receipt-emitted',
    TRANSFER_COMPLETED: 'yape.events.v1.transfer-completed',
    TRANSFER_FAILED: 'yape.events.v1.transfer-failed',
  },
  PROJECTIONS: {
    TRANSFER_STATE: 'yape.projections.v1.transfer-state',
  },
  DLQ: 'yape.dlq.v1.transfers',
} as const;

export const ALL_TOPICS = [
  ...Object.values(TOPICS.COMMANDS),
  ...Object.values(TOPICS.EVENTS),
  ...Object.values(TOPICS.PROJECTIONS),
  TOPICS.DLQ,
];
