import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Consumer, EachMessagePayload, Kafka } from 'kafkajs';
import { topicPattern } from '../../../domain/topics';

@Injectable()
export class NotifyConsumer implements OnModuleInit {
  private readonly logger = new Logger(NotifyConsumer.name);
  private consumer: Consumer;

  constructor() {
    const kafka = new Kafka({
      clientId: 'yape-notify-consumer',
      brokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
    });
    this.consumer = kafka.consumer({ groupId: 'yape-notify-consumer', metadataMaxAge: 30_000 });
  }

  async onModuleInit(): Promise<void> {
    await this.consumer.connect();
    await this.consumer.subscribe({
      topic: topicPattern('PAYMENT_SETTLED'),
      fromBeginning: false,
    });

    await this.consumer.run({
      eachMessage: async (payload: EachMessagePayload) => {
        await this.handleMessage(payload);
      },
    });

    this.logger.log('NotifyConsumer started, subscribed to *.payments.payment.settled.v1');
  }

  private async handleMessage(payload: EachMessagePayload): Promise<void> {
    const { message } = payload;
    const event = JSON.parse(message.value!.toString());

    this.logger.log(
      `[NOTIFICATION] Payment ${event.paymentId} settled. Sending push/email notification.`,
    );
  }
}
