// Derivar del request permitiría colisiones si el cliente reintenta con datos distintos.
export function buildIdempotencyKey(sagaId: string, step: string): string {
  return `${sagaId}::${step}`;
}
