import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'processed_events' })
@Index(['consumerName', 'eventId'], { unique: true })
export class ProcessedEventEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'consumer_name', type: 'varchar', length: 80 })
  consumerName: string;

  @Column({ name: 'event_id', type: 'uuid' })
  eventId: string;

  @Column({ name: 'payment_id', type: 'uuid' })
  paymentId: string;

  @Column({ name: 'processed_at', type: 'timestamptz' })
  processedAt: Date;
}