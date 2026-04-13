import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { Consumer, Kafka } from 'kafkajs';
import {
  ConsumerName,
  PaymentCreatedEvent,
  PaymentFailedEvent,
} from '@app/contracts';
import {
  DeadLetterEventEntity,
  PaymentProcessingStepEntity,
  PaymentStepName,
  PaymentStepStatus,
  ProcessedEventEntity,
} from '@app/database';
import { KafkaService } from '@app/kafka';
import { PaymentStatusAggregatorService } from '@app/payments-domain';
import { randomUUID } from 'crypto';

@Injectable()
export class FraudConsumerService implements OnModuleInit {
  private readonly logger = new Logger(FraudConsumerService.name);
  private readonly kafka: Kafka;
  private readonly consumer: Consumer;
  private readonly maxRetries = Number(process.env.MAX_CONSUMER_RETRIES || 3);

  constructor(
    private readonly dataSource: DataSource,
    private readonly kafkaService: KafkaService,
    private readonly paymentStatusAggregatorService: PaymentStatusAggregatorService,
    @InjectRepository(PaymentProcessingStepEntity)
    private readonly paymentStepRepository: Repository<PaymentProcessingStepEntity>,
    @InjectRepository(ProcessedEventEntity)
    private readonly processedEventRepository: Repository<ProcessedEventEntity>,
    @InjectRepository(DeadLetterEventEntity)
    private readonly deadLetterRepository: Repository<DeadLetterEventEntity>,
  ) {
    const brokers = [process.env.KAFKA_BROKER || 'localhost:9092'];

    this.kafka = new Kafka({
      clientId: 'fraud-consumer',
      brokers,
    });

    this.consumer = this.kafka.consumer({
      groupId: 'fraud-consumer-group-v2',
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

    this.logger.log('Fraud consumer connected and subscribed');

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

        let lastErrorMessage = 'Unknown error';

        for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
          try {
            await this.processEvent(event);

            this.logger.log(
              `Event ${event.eventId} processed successfully on attempt ${attempt}`,
            );

            return;
          } catch (error) {
            lastErrorMessage =
              error instanceof Error ? error.message : 'Unknown error';

            this.logger.error(
              `Error processing event ${event.eventId}. Attempt ${attempt}/${this.maxRetries}: ${lastErrorMessage}`,
              error instanceof Error ? error.stack : undefined,
            );
          }
        }

        await this.sendToDeadLetter(event, lastErrorMessage);
      },
    });
  }

  private async processEvent(event: PaymentCreatedEvent): Promise<void> {
    const alreadyProcessed = await this.processedEventRepository.findOne({
      where: {
        consumerName: ConsumerName.FRAUD,
        eventId: event.eventId,
      },
    });

    if (alreadyProcessed) {
      this.logger.warn(
        `Event ${event.eventId} already processed by ${ConsumerName.FRAUD}`,
      );
      return;
    }

    // Simulación de error técnico para probar DLT
    if (event.countryCode === 'ZZ') {
      throw new Error('Simulated fraud infrastructure failure for testing');
    }

    const fraudPassed = event.amountMinor <= 100000;

    await this.dataSource.transaction(async (manager) => {
      const processedEvent = manager.create(ProcessedEventEntity, {
        consumerName: ConsumerName.FRAUD,
        eventId: event.eventId,
        paymentId: event.paymentId,
        processedAt: new Date(),
      });

      await manager.save(processedEvent);

      const fraudStep = await manager.findOne(PaymentProcessingStepEntity, {
        where: {
          paymentId: event.paymentId,
          stepName: PaymentStepName.FRAUD,
        },
      });

      if (!fraudStep) {
        throw new Error(`Fraud step not found for payment ${event.paymentId}`);
      }

      fraudStep.status = fraudPassed
        ? PaymentStepStatus.COMPLETED
        : PaymentStepStatus.FAILED;

      fraudStep.lastError = fraudPassed
        ? null
        : 'Fraud rule rejected payment because amount exceeded threshold';

      await manager.save(fraudStep);
    });

    await this.paymentStatusAggregatorService.recomputePaymentStatus(
      event.paymentId,
    );

    this.logger.log(
      `Fraud processed for payment ${event.paymentId}. Result: ${
        event.amountMinor <= 100000 ? 'completed' : 'failed'
      }`,
    );
  }

  private async sendToDeadLetter(
    event: PaymentCreatedEvent,
    errorMessage: string,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const deadLetter = manager.create(DeadLetterEventEntity, {
        eventId: event.eventId,
        consumerName: ConsumerName.FRAUD,
        topic: process.env.PAYMENT_FAILED_TOPIC || 'payment.failed.v1',
        payload: event,
        errorMessage,
      });

      await manager.save(deadLetter);

      const fraudStep = await manager.findOne(PaymentProcessingStepEntity, {
        where: {
          paymentId: event.paymentId,
          stepName: PaymentStepName.FRAUD,
        },
      });

      if (fraudStep) {
        fraudStep.status = PaymentStepStatus.FAILED;
        fraudStep.lastError = errorMessage;
        await manager.save(fraudStep);
      }
    });

    await this.paymentStatusAggregatorService.recomputePaymentStatus(
      event.paymentId,
    );

    const failedEvent: PaymentFailedEvent = {
      eventId: randomUUID(),
      eventType: 'payment.failed.v1',
      occurredAt: new Date().toISOString(),
      paymentId: event.paymentId,
      originalEventId: event.eventId,
      consumerName: ConsumerName.FRAUD,
      errorMessage,
      payload: event,
    };

    await this.kafkaService.send(
      process.env.PAYMENT_FAILED_TOPIC || 'payment.failed.v1',
      event.paymentId,
      failedEvent,
    );

    this.logger.error(
      `Event ${event.eventId} moved to dead letter handling for payment ${event.paymentId}`,
    );
  }
}