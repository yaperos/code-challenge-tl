export const KAFKA_TOPICS = {
  PAYMENT_CREATED: 'payment.created.v1',
  PAYMENT_SETTLED: 'payment.settled.v1',
  PAYMENT_FAILED: 'payment.failed.v1',
  PAYMENT_CREATED_DLT: 'payment.created.v1.dlt',
} as const;

export const CONSUMER_GROUPS = {
  FRAUD: 'fraud-consumer-group',
  LEDGER: 'ledger-consumer-group',
  NOTIFY: 'notify-consumer-group',
  STATUS_SAGA: 'status-saga-group',
} as const;
