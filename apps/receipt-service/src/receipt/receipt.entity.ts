import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
} from 'typeorm';

@Entity('receipts')
export class ReceiptEntity {
  @PrimaryColumn('uuid')
  id!: string;

  @Column('uuid')
  sagaId!: string;

  @Column('uuid')
  debitWalletId!: string;

  @Column('uuid')
  creditWalletId!: string;

  @Column('bigint')
  amount!: string;

  @Column({ length: 3 })
  currency!: string; // ISO 4217

  @Column({ type: 'float' })
  fxRate!: number;

  @CreateDateColumn()
  createdAt!: Date;
}
