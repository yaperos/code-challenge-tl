// src/domain/entities/payment.entity.ts
@Entity('payments')
export class Payment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column('decimal')
  amount: number;

  @Column()
  status: string; // PENDING, SETTLED, FAILED

  @CreateDateColumn()
  createdAt: Date;
}

// src/domain/entities/outbox.entity.ts
@Entity('outbox_events')
export class OutboxEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  type: string; // 'payment.created'

  @Column('jsonb')
  payload: any;

  @Column({ default: 'PENDING' })
  status: string; // PENDING, PROCESSED
}