import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Consumer, Kafka } from 'kafkajs';
import { DataSource, Repository } from 'typeorm';
import { ConsumerName, PaymentCreatedEvent } from '@app/contracts';
import {
  PaymentProcessingStepEntity,
  PaymentStepName,
  PaymentStepStatus,
  ProcessedEventEntity,
} from '@app/database';

@Injectable()
export class NotifyConsumerService implements OnModuleInit {
  private readonly logger = new Logger(NotifyConsumerService.name);
  private readonly kafka: Kafka;
  private readonly consumer: Consumer;

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(PaymentProcessingStepEntity)
    private readonly paymentStepRepository: Repository<PaymentProcessingStepEntity>,
    @InjectRepository(ProcessedEventEntity)
    private readonly processedEventRepository: Repository<ProcessedEventEntity>,
  ) {
    const brokers = [process.env.KAFKA_BROKER || 'localhost:9092'];

    this.kafka = new Kafka({
      clientId: 'notify-consumer',
      brokers,
    });

    this.consumer = this.kafka.consumer({
      groupId: 'notify-consumer-group',
    });
  }

  async onModuleInit(): Promise<void> {
    this.logger.log(`Kafka broker: ${process.env.KAFKA_BROKER}`);
    this.logger.log(
      `Subscribing to topic: ${process.env.PAYMENT_CREATED_TOPIC || 'payment.created.v1'}`,
    );

    await this.consumer.connect();
    await this.consumer.subscribe({
      topic: process.env.PAYMENT_CREATED_TOPIC || 'payment.created.v1',
      fromBeginning: true,
    });

    this.logger.log('Notify consumer connected and subscribed');

    await this.consumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        const rawValue = message.value?.toString();

        if (!rawValue) {
          this.logger.warn('Received empty message');
          return;
        }

        this.logger.log(`Raw message: ${rawValue}`);

        const event = JSON.parse(rawValue) as PaymentCreatedEvent;

        this.logger.log(
          `Received event ${event.eventId} for payment ${event.paymentId} from topic ${topic} partition ${partition}`,
        );

        try {
          await this.processEvent(event);
        } catch (error) {
          this.logger.error(
            `Error processing notify event ${event.eventId}: ${
              error instanceof Error ? error.message : 'Unknown error'
            }`,
            error instanceof Error ? error.stack : undefined,
          );
        }
      },
    });
  }

  private async processEvent(event: PaymentCreatedEvent): Promise<void> {
    const alreadyProcessed = await this.processedEventRepository.findOne({
      where: {
        consumerName: ConsumerName.NOTIFY,
        eventId: event.eventId,
      },
    });

    if (alreadyProcessed) {
      this.logger.warn(
        `Event ${event.eventId} already processed by ${ConsumerName.NOTIFY}`,
      );
      return;
    }

    await this.dataSource.transaction(async (manager) => {
      const processedEvent = manager.create(ProcessedEventEntity, {
        consumerName: ConsumerName.NOTIFY,
        eventId: event.eventId,
        paymentId: event.paymentId,
        processedAt: new Date(),
      });

      await manager.save(processedEvent);

      const notifyStep = await manager.findOne(PaymentProcessingStepEntity, {
        where: {
          paymentId: event.paymentId,
          stepName: PaymentStepName.NOTIFY,
        },
      });

      if (!notifyStep) {
        throw new Error(`Notify step not found for payment ${event.paymentId}`);
      }

      notifyStep.status = PaymentStepStatus.COMPLETED;
      notifyStep.lastError = null;

      await manager.save(notifyStep);
    });

    this.logger.log(
      `Notify processed for payment ${event.paymentId}. Result: completed`,
    );
  }
}