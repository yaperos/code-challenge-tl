import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Kafka, Producer } from 'kafkajs';
import { Repository } from 'typeorm';
import { OutboxEventOrmEntity } from '../database/entities/outbox-event.orm-entity';

@Injectable()
export class OutboxRelayService {
  private readonly logger = new Logger(OutboxRelayService.name);
  private producer: Producer;
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private readonly pollIntervalMs: number;
  private readonly batchSize: number;

  constructor(
    @InjectRepository(OutboxEventOrmEntity)
    private readonly outboxRepo: Repository<OutboxEventOrmEntity>,
  ) {
    const kafka = new Kafka({
      clientId: 'yape-outbox-relay',
      brokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
    });
    this.producer = kafka.producer();
    this.pollIntervalMs = parseInt(
      process.env.OUTBOX_POLL_INTERVAL_MS || '1000',
      10,
    );
    this.batchSize = parseInt(process.env.OUTBOX_BATCH_SIZE || '100', 10);
  }

  async start(): Promise<void> {
    await this.producer.connect();
    this.logger.log('Outbox relay producer connected');

    this.intervalId = setInterval(async () => {
      try {
        await this.pollAndPublish();
      } catch (error) {
        this.logger.error(`Outbox relay poll error: ${error}`);
      }
    }, this.pollIntervalMs);

    this.logger.log(
      `Outbox relay started (poll every ${this.pollIntervalMs}ms, batch size ${this.batchSize})`,
    );
  }

  async stop(): Promise<void> {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    await this.producer.disconnect();
    this.logger.log('Outbox relay stopped');
  }

  async pollAndPublish(): Promise<void> {
    const events = await this.outboxRepo.find({
      where: { published: false },
      order: { createdAt: 'ASC' },
      take: this.batchSize,
    });

    if (events.length === 0) return;

    this.logger.debug(`Found ${events.length} unpublished outbox events`);

    for (const event of events) {
      try {
        await this.producer.send({
          topic: event.topic,
          messages: [
            {
              key: event.aggregateId,
              value: JSON.stringify(event.payload),
            },
          ],
        });

        await this.outboxRepo.update(event.id, { published: true });

        this.logger.debug(
          `Published outbox event ${event.id} to ${event.topic}`,
        );
      } catch (error) {
        this.logger.error(
          `Failed to publish outbox event ${event.id}: ${error}`,
        );
      }
    }
  }
}
