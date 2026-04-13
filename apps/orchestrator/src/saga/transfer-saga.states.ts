export enum SagaState {
  PENDING      = 'PENDING',
  DEBITED      = 'DEBITED',
  CREDITED     = 'CREDITED',
  FX_SETTLED   = 'FX_SETTLED',
  COMPLETED    = 'COMPLETED',
  COMPENSATING = 'COMPENSATING', // ReverseDebit en curso
  AMBIGUOUS    = 'AMBIGUOUS',    // FX no respondió — requiere reconciliación manual
  FAILED       = 'FAILED',
}
