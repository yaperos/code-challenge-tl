export interface TransferReadModel {
  transferId: string;
  status: string;
  sourceWalletId: string;
  destinationWalletId: string;
  amountCents: string;
  sourceCurrency: string;
  destinationCurrency: string;
  exchangeRate: string | null;
  sourceCountry: string;
  destinationCountry: string;
  currentStep: string;
  stepHistory: Array<{
    step: string;
    status: string;
    occurredAt: string;
    eventId: string;
  }>;
  failureReason: string | null;
  compensated: boolean;
  receiptId: string | null;
  sagaEvents: Array<{ eventId: string; eventType: string; occurredAt: string }>;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}
