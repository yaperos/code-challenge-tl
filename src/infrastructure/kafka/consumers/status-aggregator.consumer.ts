import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Kafka, Consumer, EachMessagePayload } from 'kafkajs';
import { AggregateStatusUseCase } from '../../../application/use-cases/aggregate-status.use-case';
import { topicPattern, BASE_TOPICS, baseTopicOf } from '../../../domain/topics';

@Injectable()
export class StatusAggregatorConsumer implements OnModuleInit {
  private readonly logger = new Logger(StatusAggregatorConsumer.name);
  private consumer: Consumer;

  constructor(
    private readonly aggregateStatusUseCase: AggregateStatusUseCase,
  ) {
    const kafka = new Kafka({
      clientId: 'yape-status-aggregator',
      brokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
    });
    this.consumer = kafka.consumer({ groupId: 'yape-status-aggregator', metadataMaxAge: 30_000 });
  }

  async onModuleInit(): Promise<void> {
    await this.consumer.connect();
    await this.consumer.subscribe({
      topics: [topicPattern('FRAUD_COMPLETED'), topicPattern('LEDGER_POSTED')],
      fromBeginning: false,
    });

    await this.consumer.run({
      eachMessage: async (payload: EachMessagePayload) => {
        await this.handleMessage(payload);
      },
    });

    this.logger.log(
      'StatusAggregatorConsumer started, subscribed to *.payments.fraud.completed.v1 and *.payments.ledger.posted.v1',
    );
  }

  private async handleMessage(payload: EachMessagePayload): Promise<void> {
    const { topic, message } = payload;
    const event = JSON.parse(message.value!.toString());

    const baseTopic = baseTopicOf(topic);
    const source = baseTopic === BASE_TOPICS.FRAUD_COMPLETED ? 'fraud' : 'ledger';

    await this.aggregateStatusUseCase.execute({
      paymentId: event.paymentId,
      country: event.country,
      source,
    });
  }
}
