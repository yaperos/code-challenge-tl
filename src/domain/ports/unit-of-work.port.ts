import { PaymentRepositoryPort } from './payment.repository.port';
import { OutboxRepositoryPort } from './outbox.repository.port';
import { ConsumerAckRepositoryPort } from './consumer-ack.repository.port';
import { LedgerRepositoryPort } from './ledger.repository.port';
import { FraudResultRepositoryPort } from './fraud-result.repository.port';

export const UNIT_OF_WORK = Symbol('UnitOfWork');

export interface UnitOfWork {
  start(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  getPaymentRepository(): PaymentRepositoryPort;
  getOutboxRepository(): OutboxRepositoryPort;
  getConsumerAckRepository(): ConsumerAckRepositoryPort;
  getLedgerRepository(): LedgerRepositoryPort;
  getFraudResultRepository(): FraudResultRepositoryPort;
}
