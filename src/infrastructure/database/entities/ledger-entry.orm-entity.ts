import {
  Entity,
  Column,
  PrimaryColumn,
  CreateDateColumn,
  Index,
} from 'typeorm';

@Entity('ledger_entries')
export class LedgerEntryOrmEntity {
  @PrimaryColumn('uuid')
  id!: string;

  @Index('idx_ledger_payment')
  @Column('uuid', { name: 'payment_id' })
  paymentId!: string;

  @Column('varchar', { length: 100, nullable: true, name: 'debit_account' })
  debitAccount!: string | null;

  @Column('varchar', { length: 100, nullable: true, name: 'credit_account' })
  creditAccount!: string | null;

  @Column('decimal', { precision: 18, scale: 2 })
  amount!: number;

  @Column('varchar', { length: 3 })
  currency!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
