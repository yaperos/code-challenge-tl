import {
    Column,
    CreateDateColumn,
    Entity,
    Index,
    PrimaryGeneratedColumn,
    UpdateDateColumn,
  } from 'typeorm';
  
  export enum PaymentStepName {
    FRAUD = 'fraud',
    LEDGER = 'ledger',
    NOTIFY = 'notify',
  }
  
  export enum PaymentStepStatus {
    PENDING = 'pending',
    COMPLETED = 'completed',
    FAILED = 'failed',
  }
  
  @Entity({ name: 'payment_processing_steps' })
  @Index(['paymentId', 'stepName'], { unique: true })
  export class PaymentProcessingStepEntity {
    @PrimaryGeneratedColumn('uuid')
    id: string;
  
    @Column({ name: 'payment_id', type: 'uuid' })
    paymentId: string;
  
    @Column({
      name: 'step_name',
      type: 'enum',
      enum: PaymentStepName,
    })
    stepName: PaymentStepName;
  
    @Column({
      type: 'enum',
      enum: PaymentStepStatus,
      default: PaymentStepStatus.PENDING,
    })
    status: PaymentStepStatus;
  
    @Column({ name: 'last_error', type: 'text', nullable: true })
    lastError: string | null;
  
    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
  
    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
  }