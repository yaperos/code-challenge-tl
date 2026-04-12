import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Unique,
} from 'typeorm';


@Entity('processed_events')
@Unique(['eventId', 'consumerName'])
export class ProcessedEvent {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'event_id' })
  eventId!: string;

  @Column({ name: 'consumer_name' })
  consumerName!: string;

  @CreateDateColumn({ name: 'processed_at' })
  processedAt!: Date;
}
