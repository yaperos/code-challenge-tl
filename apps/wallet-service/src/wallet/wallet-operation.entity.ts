import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

export enum OperationType {
  DEBIT         = 'DEBIT',
  CREDIT        = 'CREDIT',
  REVERSE_DEBIT = 'REVERSE_DEBIT',
}

@Entity('wallet_operations')
export class WalletOperationEntity {
  @PrimaryColumn()
  idempotencyKey!: string;

  @Column('uuid')
  walletId!: string;

  @Column({ type: 'enum', enum: OperationType })
  type!: OperationType;

  @Column('bigint')
  amount!: string;

  @CreateDateColumn()
  createdAt!: Date;
}
