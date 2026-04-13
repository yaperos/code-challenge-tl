import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';
import { SagaState } from './transfer-saga.states';

@Entity('transfer_sagas')
export class TransferSagaEntity {
  @PrimaryColumn('uuid')
  id!: string;

  @Column({ unique: true })
  idempotencyKey!: string;

  @Column({ type: 'enum', enum: SagaState, default: SagaState.PENDING })
  state!: SagaState;

  @Column('uuid')
  debitWalletId!: string;

  @Column('uuid')
  creditWalletId!: string;

  @Column('bigint')
  amount!: string;

  @Column({ length: 3 })
  currency!: string; // ISO 4217

  @Column({ type: 'text', nullable: true })
  failureReason!: string | null;

  @Column({ type: 'float', nullable: true })
  fxRate!: number | null;

  @VersionColumn()
  version!: number;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
