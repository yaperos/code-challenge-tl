import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { KafkaService } from '@app/kafka';
import {
  OutboxEventEntity,
  OutboxEventStatus,
} from '@app/database';
import { Repository } from 'typeorm';

@Injectable()
export class OutboxRelayService implements OnModuleInit {
  private readonly logger = new Logger(OutboxRelayService.name);
  private isProcessing = false;

  constructor(
    @InjectRepository(OutboxEventEntity)
    private readonly outboxRepository: Repository<OutboxEventEntity>,
    private readonly kafkaService: KafkaService,
  ) {}

  onModuleInit() {
    this.logger.log('Outbox relay started');
    setInterval(() => {
      void this.processPendingEvents();
    }, 3000);
  }

  async processPendingEvents(): Promise<void> {
    if (this.isProcessing) {
      return;
    }

    this.isProcessing = true;

    try {
      const pendingEvents = await this.outboxRepository.find({
        where: { status: OutboxEventStatus.PENDING },
        order: { createdAt: 'ASC' },
        take: 20,
      });

      if (!pendingEvents.length) {
        return;
      }

      this.logger.log(`Found ${pendingEvents.length} pending outbox event(s)`);

      for (const event of pendingEvents) {
        try {
          await this.kafkaService.send(
            event.topic,
            event.aggregateId,
            event.payload,
          );

          event.status = OutboxEventStatus.PUBLISHED;
          event.publishedAt = new Date();
          event.lastError = null;

          await this.outboxRepository.save(event);

          this.logger.log(
            `Published outbox event ${event.eventId} to topic ${event.topic}`,
          );
        } catch (error) {
          event.attempts += 1;
          event.lastError =
            error instanceof Error ? error.message : 'Unknown relay error';

          await this.outboxRepository.save(event);

          this.logger.error(
            `Failed publishing outbox event ${event.eventId}: ${event.lastError}`,
          );
        }
      }
    } finally {
      this.isProcessing = false;
    }
  }
}