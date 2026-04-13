import { v4 as uuidv4 } from 'uuid';

export interface DomainEvent {
  readonly eventId: string;
  readonly eventType: string;
  readonly version: number;
  readonly occurredAt: string;
  readonly correlationId: string;
  readonly causationId: string;
  readonly sagaId: string;
  readonly country: string;
}

export function buildEventMetadata(params: {
  sagaId: string;
  country: string;
  causationId: string;
  correlationId: string;
  eventType: string;
  version?: number;
}): Omit<DomainEvent, 'payload'> {
  return {
    eventId: uuidv4(),
    eventType: params.eventType,
    version: params.version ?? 1,
    occurredAt: new Date().toISOString(),
    correlationId: params.correlationId,
    causationId: params.causationId,
    sagaId: params.sagaId,
    country: params.country,
  };
}
