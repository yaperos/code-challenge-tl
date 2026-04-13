export interface ReceiptEmittedEvent {
  sagaId: string;
  receiptId: string;
  emittedAt: string; // ISO 8601
}
