export interface PaymentCreatedEvent {
  eventId: string;
  paymentId: string;
  amount: number;
  currency: string;
  sourceCountry: string;
  destinationCountry: string;
  senderId: string;
  receiverId: string;
  createdAt: string;
}

export interface PaymentSettledEvent {
  eventId: string;
  paymentId: string;
  settledAt: string;
}

export interface PaymentFailedEvent {
  eventId: string;
  paymentId: string;
  reason: string;
  failedAt: string;
  originalEvent: PaymentCreatedEvent;
}
