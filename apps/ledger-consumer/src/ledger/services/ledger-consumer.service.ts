import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { InjectRepository } from '@nestjs/typeorm';
import { Consumer, Kafka } from 'kafkajs';
import { ConsumerName, PaymentCreatedEvent } from '@app/contracts';
import {
  LedgerEntryEntity,
  PaymentProcessingStepEntity,
  PaymentStepName,
  PaymentStepStatus,
  ProcessedEventEntity,
} from '@app/database';
import { PaymentStatusAggregatorService } from '@app/payments-domain';

@Injectable()
export class LedgerConsumerService implements OnModuleInit {
  private readonly logger = new Logger(LedgerConsumerService.name);
  private readonly kafka: Kafka;
  private readonly consumer: Consumer;

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(LedgerEntryEntity)
    private readonly ledgerRepository: Repository<LedgerEntryEntity>,
    @InjectRepository(PaymentProcessingStepEntity)
    private readonly paymentStepRepository: Repository<PaymentProcessingStepEntity>,
    @InjectRepository(ProcessedEventEntity)
    private readonly processedEventRepository: Repository<ProcessedEventEntity>,
    private readonly paymentStatusAggregatorService: PaymentStatusAggregatorService,
  ) {
    const brokers = [process.env.KAFKA_BROKER || 'localhost:9092'];

    this.kafka = new Kafka({
      clientId: 'ledger-consumer',
      brokers,
    });

    this.consumer = this.kafka.consumer({
      groupId: 'ledger-consumer-group',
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

    this.logger.log('Ledger consumer connected and subscribed');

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
            `Error processing event ${event.eventId}: ${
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
        consumerName: ConsumerName.LEDGER,
        eventId: event.eventId,
      },
    });

    if (alreadyProcessed) {
      this.logger.warn(
        `Event ${event.eventId} already processed by ${ConsumerName.LEDGER}`,
      );
      return;
    }

    await this.dataSource.transaction(async (manager) => {
      const processedEvent = manager.create(ProcessedEventEntity, {
        consumerName: ConsumerName.LEDGER,
        eventId: event.eventId,
        paymentId: event.paymentId,
        processedAt: new Date(),
      });

      await manager.save(processedEvent);

      const existingLedgerEntry = await manager.findOne(LedgerEntryEntity, {
        where: {
          paymentId: event.paymentId,
        },
      });

      if (!existingLedgerEntry) {
        const ledgerEntry = manager.create(LedgerEntryEntity, {
          paymentId: event.paymentId,
          amountMinor: String(event.amountMinor),
          currency: event.currency,
        });

        await manager.save(ledgerEntry);
      }

      const ledgerStep = await manager.findOne(PaymentProcessingStepEntity, {
        where: {
          paymentId: event.paymentId,
          stepName: PaymentStepName.LEDGER,
        },
      });

      if (!ledgerStep) {
        throw new Error(`Ledger step not found for payment ${event.paymentId}`);
      }

      ledgerStep.status = PaymentStepStatus.COMPLETED;
      ledgerStep.lastError = null;

      await manager.save(ledgerStep);
    });

    await this.paymentStatusAggregatorService.recomputePaymentStatus(event.paymentId);

    this.logger.log(
      `Ledger processed for payment ${event.paymentId}. Result: completed`,
    );
  }
}