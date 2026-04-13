import {
    Column,
    CreateDateColumn,
    Entity,
    PrimaryGeneratedColumn,
    UpdateDateColumn,
  } from 'typeorm';
  
  export enum PaymentStatus {
    PENDING = 'pending',
    SETTLED = 'settled',
    FAILED = 'failed',
  }
  
  @Entity({ name: 'payments' })
  export class PaymentEntity {
    @PrimaryGeneratedColumn('uuid')
    id: string;
  
    @Column({ name: 'country_code', type: 'varchar', length: 2 })
    countryCode: string;
  
    @Column({ name: 'amount_minor', type: 'bigint' })
    amountMinor: string;
  
    @Column({ type: 'varchar', length: 3 })
    currency: string;
  
    @Column({
      type: 'enum',
      enum: PaymentStatus,
      default: PaymentStatus.PENDING,
    })
    status: PaymentStatus;
  
    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
  
    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
  }