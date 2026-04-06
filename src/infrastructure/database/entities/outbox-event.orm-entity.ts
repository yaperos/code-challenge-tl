import {
  Entity,
  Column,
  PrimaryColumn,
  CreateDateColumn,
  Index,
} from 'typeorm';

@Entity('outbox_events')
export class OutboxEventOrmEntity {
  @PrimaryColumn('uuid')
  id!: string;

  @Column('uuid', { name: 'aggregate_id' })
  aggregateId!: string;

  @Column('varchar', { length: 255 })
  topic!: string;

  @Column('jsonb')
  payload!: object;

  @Index('idx_outbox_unpublished')
  @Column('boolean', { default: false })
  published!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
