import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, Producer, Partitioners } from 'kafkajs';

@Injectable()
export class KafkaProducer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(KafkaProducer.name);
  private producer!: Producer;

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit(): Promise<void> {
    const brokers = this.configService.getOrThrow<string>('KAFKA_BROKERS').split(',');
    const clientId = this.configService.getOrThrow<string>('KAFKA_CLIENT_ID');

    const kafka = new Kafka({
      clientId,
      brokers,
      retry: { retries: 10, initialRetryTime: 300 },
    });

    this.producer = kafka.producer({
      createPartitioner: Partitioners.DefaultPartitioner,
      idempotent: false,
    });

    await this.producer.connect();
    this.logger.log('Kafka producer connected');
  }

  async onModuleDestroy(): Promise<void> {
    await this.producer.disconnect();
  }

  async publish(message: {
    topic: string;
    key: string;
    value: Record<string, unknown>;
  }): Promise<void> {
    await this.producer.send({
      topic: message.topic,
      messages: [
        {
          key: message.key,
          value: JSON.stringify(message.value),
          headers: {
            correlationId: String((message.value as Record<string, unknown>)['correlationId'] ?? ''),
            eventType: String((message.value as Record<string, unknown>)['eventType'] ?? ''),
          },
        },
      ],
    });
  }
}
