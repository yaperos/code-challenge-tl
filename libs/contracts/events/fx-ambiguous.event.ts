// FX no respondió dentro de FX_TIMEOUT_MS. Estado terminal-pendiente:
// requiere reconciliación manual — el orquestador no reintenta automáticamente.
export interface FxAmbiguousEvent {
  sagaId: string;
  timeoutMs: number;
  attemptedAt: string; // ISO 8601
}
