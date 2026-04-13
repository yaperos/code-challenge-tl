export interface PaymentCreatedEvent {
    eventId: string;
    eventType: 'payment.created.v1';
    occurredAt: string;
    paymentId: string;
    countryCode: string;
    amountMinor: number;
    currency: string;
  }