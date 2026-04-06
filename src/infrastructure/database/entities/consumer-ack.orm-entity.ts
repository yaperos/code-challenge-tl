import { Entity, Column, PrimaryColumn, CreateDateColumn } from 'typeorm';

@Entity('consumer_acks')
export class ConsumerAckOrmEntity {
  @PrimaryColumn('uuid', { name: 'event_id' })
  eventId!: string;

  @PrimaryColumn('varchar', { length: 50, name: 'consumer_name' })
  consumerName!: string;

  @CreateDateColumn({ name: 'processed_at', type: 'timestamptz' })
  processedAt!: Date;
}
