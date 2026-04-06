import { LedgerEntry } from '../entities/ledger-entry.entity';

export const LEDGER_REPOSITORY_PORT = Symbol('LedgerRepositoryPort');

export interface LedgerRepositoryPort {
  savePair(entries: [LedgerEntry, LedgerEntry]): Promise<void>;
  findByPaymentId(paymentId: string): Promise<LedgerEntry[]>;
  existsByPaymentId(paymentId: string): Promise<boolean>;
}
