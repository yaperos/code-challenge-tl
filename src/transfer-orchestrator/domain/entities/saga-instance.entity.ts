import {
  Entity, Column, PrimaryColumn, VersionColumn,
  CreateDateColumn, UpdateDateColumn,
} from 'typeorm';
import { TransferStatus, SagaStep } from '../enums/transfer-status.enum';

export interface StepRecord {
  step: string;
  status: 'STARTED' | 'COMPLETED' | 'FAILED' | 'COMPENSATED';
  occurredAt: string;
  eventId: string;
}

export interface CompensationContext {
  debitEventId?: string;
  walletSourceId?: string;
  walletDestinationId?: string;
  amountCents?: string;
  currency?: string;
}

@Entity('saga_instances')
export class SagaInstanceEntity {
  @PrimaryColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 30, default: TransferStatus.PENDING })
  status!: TransferStatus;

  @Column({ name: 'current_step', type: 'varchar', length: 30, default: SagaStep.CREATE })
  currentStep!: SagaStep;

  @Column({ name: 'retry_count', type: 'int', default: 0 })
  retryCount!: number;

  @Column({ name: 'step_history', type: 'jsonb', default: '[]' })
  stepHistory!: StepRecord[];

  @Column({ name: 'compensation_context', type: 'jsonb', nullable: true })
  compensationContext!: CompensationContext | null;

  @Column({ name: 'fx_timeout_at', type: 'timestamptz', nullable: true })
  fxTimeoutAt!: Date | null;

  @Column({ type: 'char', length: 2, default: 'PE' })
  country!: string;

  @Column({ name: 'correlation_id', type: 'varchar', length: 100 })
  correlationId!: string;

  @Column({ name: 'last_processed_event_id', type: 'varchar', length: 100, nullable: true })
  lastProcessedEventId!: string | null;

  @VersionColumn()
  version!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
