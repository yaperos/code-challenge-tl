import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  Index,
} from 'typeorm';

@Entity('fraud_results')
export class FraudResultOrmEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index('idx_fraud_payment')
  @Column('uuid', { name: 'payment_id' })
  paymentId!: string;

  @Column('varchar', { length: 10, name: 'risk_score' })
  riskScore!: string;

  @Column('boolean')
  approved!: boolean;

  @CreateDateColumn({ name: 'evaluated_at', type: 'timestamptz' })
  evaluatedAt!: Date;
}
