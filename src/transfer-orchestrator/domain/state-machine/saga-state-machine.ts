import { TransferStatus } from '../enums/transfer-status.enum';

/**
 * State machine de la saga de transferencia.
 *
 * WHY: Modelamos las transiciones como un mapa explícito (whitelist) en vez de
 * validar con ifs dispersos. Esto garantiza que ningún consumer de Kafka pueda
 * llevar la saga a un estado imposible por duplicación o reordenamiento de mensajes.
 *
 * WHY FX_AMBIGUOUS existe como estado separado:
 * Un timeout del proveedor FX es fundamentalmente distinto a un rechazo.
 * Si rechaza → sabemos que no ejecutó → podemos compensar de inmediato.
 * Si hace timeout → no sabemos → compensar sería un error si FX sí se ejecutó.
 * FX_AMBIGUOUS suspende la saga sin compensar, esperando resolución del proveedor.
 * Si no resuelve tras N reintentos → MANUAL_REVIEW (intervención humana obligatoria).
 *
 * WHY MANUAL_REVIEW puede ir a REVERSING o COMPLETED:
 * Un humano que investiga puede determinar que FX sí ejecutó (→ COMPLETED)
 * o que definitivamente no ejecutó (→ REVERSING para compensar el débito).
 *
 * Estados terminales (sin transiciones salientes): COMPLETED, FAILED.
 */
const VALID_TRANSITIONS: Record<TransferStatus, Set<TransferStatus>> = {
  [TransferStatus.PENDING]: new Set([TransferStatus.DEBIT_PENDING, TransferStatus.FAILED]),
  [TransferStatus.DEBIT_PENDING]: new Set([TransferStatus.CREDIT_PENDING, TransferStatus.FAILED]),
  // CREDIT_PENDING → REVERSING (no FX_PENDING): si el crédito falla, debemos
  // compensar el débito antes de intentar FX. Nunca liquidamos divisa de una
  // transferencia parcialmente ejecutada.
  [TransferStatus.CREDIT_PENDING]: new Set([TransferStatus.FX_PENDING, TransferStatus.REVERSING]),
  [TransferStatus.FX_PENDING]: new Set([
    TransferStatus.RECEIPT_PENDING,
    TransferStatus.FX_AMBIGUOUS,
    TransferStatus.REVERSING,
  ]),
  [TransferStatus.FX_AMBIGUOUS]: new Set([
    TransferStatus.RECEIPT_PENDING, // FX resolvió OK después del timeout
    TransferStatus.REVERSING,       // FX confirmó fallo después del timeout
    TransferStatus.MANUAL_REVIEW,   // Agotados los reintentos automáticos
  ]),
  [TransferStatus.RECEIPT_PENDING]: new Set([TransferStatus.COMPLETED]),
  [TransferStatus.REVERSING]: new Set([TransferStatus.REVERSED]),
  // REVERSED → FAILED (no terminal): REVERSED es un estado intermedio que
  // confirma que la compensación completó. El estado final observable es FAILED.
  [TransferStatus.REVERSED]: new Set([TransferStatus.FAILED]),
  [TransferStatus.COMPLETED]: new Set(), // terminal
  [TransferStatus.FAILED]: new Set(),    // terminal
  [TransferStatus.MANUAL_REVIEW]: new Set([
    TransferStatus.REVERSING,
    TransferStatus.COMPLETED,
  ]),
};

export class InvalidTransitionError extends Error {
  constructor(from: TransferStatus, to: TransferStatus) {
    super(`Invalid saga transition: ${from} → ${to}`);
    this.name = 'InvalidTransitionError';
  }
}

export class SagaStateMachine {
  static transition(current: TransferStatus, next: TransferStatus): void {
    const allowed = VALID_TRANSITIONS[current];
    if (!allowed || !allowed.has(next)) {
      throw new InvalidTransitionError(current, next);
    }
  }

  static isTerminal(status: TransferStatus): boolean {
    return (VALID_TRANSITIONS[status]?.size ?? 0) === 0;
  }

  static canTransition(current: TransferStatus, next: TransferStatus): boolean {
    return VALID_TRANSITIONS[current]?.has(next) ?? false;
  }
}
