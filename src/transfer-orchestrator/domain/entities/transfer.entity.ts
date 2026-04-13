import {
  Entity, Column, PrimaryColumn, Index,
  CreateDateColumn, UpdateDateColumn,
} from 'typeorm';
import { TransferStatus } from '../enums/transfer-status.enum';

@Entity('transfers')
export class TransferEntity {
  @PrimaryColumn('uuid')
  id!: string;

  @Column({ name: 'source_wallet_id', type: 'varchar', length: 36 })
  sourceWalletId!: string;

  @Column({ name: 'destination_wallet_id', type: 'varchar', length: 36 })
  destinationWalletId!: string;

  @Column({ name: 'amount_cents', type: 'numeric', precision: 20, scale: 0 })
  amountCents!: string;

  @Column({ name: 'source_currency', type: 'char', length: 3 })
  sourceCurrency!: string;

  @Column({ name: 'destination_currency', type: 'char', length: 3 })
  destinationCurrency!: string;

  @Column({ name: 'source_country', type: 'char', length: 2 })
  sourceCountry!: string;

  @Column({ name: 'destination_country', type: 'char', length: 2 })
  destinationCountry!: string;

  @Column({ type: 'varchar', length: 30, default: TransferStatus.PENDING })
  status!: TransferStatus;

  @Column({ name: 'exchange_rate', type: 'numeric', precision: 20, scale: 8, nullable: true })
  exchangeRate!: string | null;

  @Index({ unique: true })
  @Column({ name: 'idempotency_key', type: 'varchar', length: 255 })
  idempotencyKey!: string;

  @Column({ name: 'correlation_id', type: 'varchar', length: 100 })
  correlationId!: string;

  @Column({ name: 'requested_by', type: 'varchar', length: 100, default: 'anonymous' })
  requestedBy!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt!: Date | null;
}
