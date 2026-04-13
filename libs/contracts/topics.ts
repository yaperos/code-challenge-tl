// Único source of truth para topic names. No usar strings directos en consumers/producers.
export enum KafkaTopic {
  // Commands: orchestrator → services
  DEBIT_WALLET     = 'wallet.debit.cmd',
  CREDIT_WALLET    = 'wallet.credit.cmd',
  REVERSE_DEBIT    = 'wallet.reverse-debit.cmd',
  SETTLE_FX        = 'fx.settle.cmd',
  EMIT_RECEIPT     = 'receipt.emit.cmd',

  // Events: services → orchestrator
  DEBIT_SUCCEEDED  = 'wallet.debit.succeeded',
  DEBIT_FAILED     = 'wallet.debit.failed',
  CREDIT_SUCCEEDED = 'wallet.credit.succeeded',
  CREDIT_FAILED    = 'wallet.credit.failed',
  FX_SETTLED       = 'fx.settled',
  FX_FAILED        = 'fx.failed',
  FX_AMBIGUOUS     = 'fx.ambiguous',
  RECEIPT_EMITTED  = 'receipt.emitted',

  // Projections: services → query-service
  TRANSFER_UPDATED = 'transfer.updated',
}
