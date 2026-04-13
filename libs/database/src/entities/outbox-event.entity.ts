import {
    Column,
    CreateDateColumn,
    Entity,
    PrimaryGeneratedColumn,
  } from 'typeorm';
  
  export enum OutboxEventStatus {
    PENDING = 'pending',
    PUBLISHED = 'published',
    FAILED = 'failed',
  }
  
  @Entity({ name: 'outbox_events' })
  export class OutboxEventEntity {
    @PrimaryGeneratedColumn('uuid')
    id: string;
  
    @Column({ name: 'event_id', type: 'uuid', unique: true })
    eventId: string;
  
    @Column({ name: 'aggregate_type', type: 'varchar', length: 50 })
    aggregateType: string;
  
    @Column({ name: 'aggregate_id', type: 'uuid' })
    aggregateId: string;
  
    @Column({ type: 'varchar', length: 120 })
    topic: string;
  
    @Column({ name: 'event_type', type: 'varchar', length: 120 })
    eventType: string;
  
    @Column({ type: 'jsonb' })
    payload: Record<string, any>;
  
    @Column({
      type: 'enum',
      enum: OutboxEventStatus,
      default: OutboxEventStatus.PENDING,
    })
    status: OutboxEventStatus;
  
    @Column({ type: 'integer', default: 0 })
    attempts: number;
  
    @Column({ name: 'last_error', type: 'text', nullable: true })
    lastError: string | null;
  
    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
  
    @Column({ name: 'published_at', type: 'timestamptz', nullable: true })
    publishedAt: Date | null;
  }