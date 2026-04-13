import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'dead_letter_events' })
export class DeadLetterEventEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'event_id', type: 'uuid' })
  eventId: string;

  @Column({ name: 'consumer_name', type: 'varchar', length: 80 })
  consumerName: string;

  @Column({ type: 'varchar', length: 120 })
  topic: string;

  @Column({ type: 'jsonb' })
  payload: Record<string, any>;

  @Column({ name: 'error_message', type: 'text' })
  errorMessage: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}