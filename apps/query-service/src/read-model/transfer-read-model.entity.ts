import {
  Column,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum TransferReadStatus {
  PENDING      = 'PENDING',
  DEBITED      = 'DEBITED',
  CREDITED     = 'CREDITED',
  FX_SETTLED   = 'FX_SETTLED',
  COMPLETED    = 'COMPLETED',
  COMPENSATING = 'COMPENSATING',
  AMBIGUOUS    = 'AMBIGUOUS',
  FAILED       = 'FAILED',
}

@Entity('transfer_read_models')
export class TransferReadModelEntity {
  @PrimaryColumn('uuid')
  sagaId!: string;

  @Column({ type: 'enum', enum: TransferReadStatus })
  status!: TransferReadStatus;

  @Column('uuid')
  debitWalletId!: string;

  @Column('uuid')
  creditWalletId!: string;

  @Column('bigint')
  amount!: string;

  @Column({ length: 3 })
  currency!: string;

  @Column({ type: 'float', nullable: true })
  fxRate!: number | null;

  @Column({ type: 'text', nullable: true })
  receiptId!: string | null;

  @Column({ type: 'text', nullable: true })
  failureReason!: string | null;

  // Versión del último evento proyectado — el cliente puede usar este campo para
  // detectar si el read model aún no refleja la saga completa.
  @Column({ default: 0 })
  eventVersion!: number;

  @UpdateDateColumn()
  updatedAt!: Date;
}
