import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, Consumer, EachMessagePayload } from 'kafkajs';
import { ALL_TOPICS } from './topics.constants';

export type MessageHandler = (
  topic: string,
  payload: Record<string, unknown>,
) => Promise<void>;

@Injectable()
export class KafkaConsumerFactory implements OnModuleDestroy {
  private readonly logger = new Logger(KafkaConsumerFactory.name);
  private readonly kafka: Kafka;
  private readonly consumers: Consumer[] = [];

  constructor(private readonly configService: ConfigService) {
    const brokers = this.configService.getOrThrow<string>('KAFKA_BROKERS').split(',');
    const clientId = this.configService.getOrThrow<string>('KAFKA_CLIENT_ID');
    this.kafka = new Kafka({
      clientId,
      brokers,
      retry: { retries: 10, initialRetryTime: 300 },
    });
  }

  async createConsumer(params: {
    groupId: string;
    topics: string[];
    handler: MessageHandler;
  }): Promise<Consumer> {
    const consumer = this.kafka.consumer({ groupId: params.groupId });
    this.consumers.push(consumer);

    // Inicialización no bloqueante: reintenta en background hasta conectar
    this.connectWithRetry(consumer, params).catch((err) =>
      this.logger.error({ message: 'Consumer failed to start after retries', groupId: params.groupId, err }),
    );

    return consumer;
  }

  private async connectWithRetry(
    consumer: Consumer,
    params: { groupId: string; topics: string[]; handler: MessageHandler },
    attempt = 1,
  ): Promise<void> {
    const maxAttempts = 20;
    const delayMs = Math.min(1000 * attempt, 15000);

    try {
      await consumer.connect();
      await consumer.subscribe({ topics: params.topics, fromBeginning: false });
      await consumer.run({
        eachMessage: async (payload: EachMessagePayload) => {
          const { topic, message } = payload;
          const raw = message.value?.toString();
          if (!raw) return;
          try {
            const parsed = JSON.parse(raw) as Record<string, unknown>;
            await params.handler(topic, parsed);
          } catch (error) {
            this.logger.error({ message: 'Error processing Kafka message', topic, error });
          }
        },
      });
      this.logger.log(`Consumer [${params.groupId}] connected and subscribed to: ${params.topics.join(', ')}`);
    } catch (err) {
      if (attempt >= maxAttempts) throw err;
      this.logger.warn({
        message: `Consumer [${params.groupId}] connection failed, retrying in ${delayMs}ms (${attempt}/${maxAttempts})`,
      });
      await new Promise((r) => setTimeout(r, delayMs));
      await this.connectWithRetry(consumer, params, attempt + 1);
    }
  }

  async ensureTopicsExist(): Promise<void> {
    const admin = this.kafka.admin();
    try {
      await admin.connect();
      const existing = await admin.listTopics();
      const missing = ALL_TOPICS.filter((t) => !existing.includes(t));
      if (missing.length > 0) {
        await admin.createTopics({
          topics: missing.map((topic) => ({
            topic,
            // 1 partición en dev es suficiente; en producción escalar
            numPartitions: 1,
            replicationFactor: 1,
          })),
        });
        this.logger.log(`Created topics: ${missing.join(', ')}`);
      }
    } finally {
      await admin.disconnect();
    }
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all(this.consumers.map((c) => c.disconnect()));
  }
}
