import { PaymentCreatedEvent } from './payment-created.event';

export interface PaymentFailedEvent {
  eventId: string;
  eventType: 'payment.failed.v1';
  occurredAt: string;
  paymentId: string;
  originalEventId: string;
  consumerName: string;
  errorMessage: string;
  payload: PaymentCreatedEvent;
}