import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Kafka, Consumer, EachMessagePayload } from 'kafkajs';
import { ProcessFraudUseCase } from '../../../application/use-cases/process-fraud.use-case';
import { HandleDLTUseCase } from '../../../application/use-cases/handle-dlt.use-case';
import { topicPattern } from '../../../domain/topics';

const MAX_RETRIES = 3;
const RETRY_BASE_MS = 1000;

@Injectable()
export class FraudConsumer implements OnModuleInit {
  private readonly logger = new Logger(FraudConsumer.name);
  private consumer: Consumer;

  constructor(
    private readonly processFraudUseCase: ProcessFraudUseCase,
    private readonly handleDLTUseCase: HandleDLTUseCase,
  ) {
    const kafka = new Kafka({
      clientId: 'yape-fraud-consumer',
      brokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
    });
    this.consumer = kafka.consumer({ groupId: 'yape-fraud-consumer', metadataMaxAge: 30_000 });
  }

  async onModuleInit(): Promise<void> {
    await this.consumer.connect();
    await this.consumer.subscribe({
      topic: topicPattern('PAYMENT_CREATED'),
      fromBeginning: false,
    });

    await this.consumer.run({
      eachMessage: async (payload: EachMessagePayload) => {
        await this.handleMessage(payload);
      },
    });

    this.logger.log('FraudConsumer started, subscribed to *.payments.payment.created.v1');
  }

  private async handleMessage(payload: EachMessagePayload): Promise<void> {
    const { message } = payload;
    const event = JSON.parse(message.value!.toString());

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        await this.processFraudUseCase.execute(event);
        return;
      } catch (error) {
        this.logger.warn(
          `Fraud processing attempt ${attempt}/${MAX_RETRIES} failed for event ${event.eventId}: ${error}`,
        );
        if (attempt < MAX_RETRIES) {
          await this.delay(RETRY_BASE_MS * Math.pow(2, attempt - 1));
        }
      }
    }

    this.logger.error(`Fraud consumer exhausted retries for event ${event.eventId}, sending to DLT`);

    await this.handleDLTUseCase.execute({
      originalEvent: event,
      error: 'Fraud consumer exhausted retries',
      retryCount: MAX_RETRIES,
      failedConsumer: 'fraud',
    });
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
