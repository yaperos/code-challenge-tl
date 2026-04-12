import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { PaymentStatus, ConsumerAckStatus } from '../common/enums.js';

@Entity('payments')
export class Payment {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'decimal', precision: 15, scale: 2 })
  amount!: number;

  @Column({ length: 3 })
  currency!: string;

  @Column({ name: 'source_country', length: 2 })
  sourceCountry!: string;

  @Column({ name: 'destination_country', length: 2 })
  destinationCountry!: string;

  @Column({ name: 'sender_id' })
  senderId!: string;

  @Column({ name: 'receiver_id' })
  receiverId!: string;

  @Column({
    type: 'enum',
    enum: PaymentStatus,
    default: PaymentStatus.PENDING,
  })
  status!: PaymentStatus;

  @Column({
    name: 'fraud_ack',
    type: 'enum',
    enum: ConsumerAckStatus,
    default: ConsumerAckStatus.PENDING,
  })
  fraudAck!: ConsumerAckStatus;

  @Column({
    name: 'ledger_ack',
    type: 'enum',
    enum: ConsumerAckStatus,
    default: ConsumerAckStatus.PENDING,
  })
  ledgerAck!: ConsumerAckStatus;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
