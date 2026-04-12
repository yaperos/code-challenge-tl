import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProcessedEvent } from '../entities/index.js';

// Servicio de idempotencia para consumidores Kafka.
// Garantiza que cada evento se procese exactamente una vez por consumidor, incluso con múltiples instancias.
@Injectable()
export class IdempotencyService {
  private readonly logger = new Logger(IdempotencyService.name);

  constructor(
    @InjectRepository(ProcessedEvent)
    private readonly processedEventRepo: Repository<ProcessedEvent>,
  ) {}

  async isAlreadyProcessed(
    eventId: string,
    consumerName: string,
  ): Promise<boolean> {
    const existing = await this.processedEventRepo.findOne({
      where: { eventId, consumerName },
    });
    return !!existing;
  }

  async markAsProcessed(
    eventId: string,
    consumerName: string,
  ): Promise<void> {
    try {
      await this.processedEventRepo.save({ eventId, consumerName });
    } catch (error: unknown) {
      // LLave unica violada — otro proceso ya marcó este evento como procesado
      if (
        error instanceof Error &&
        'code' in error &&
        (error as Record<string, unknown>).code === '23505'
      ) {
        this.logger.warn(
          `Event ${eventId} already marked as processed by ${consumerName} (concurrent insert)`,
        );
        return;
      }
      throw error;
    }
  }
}
