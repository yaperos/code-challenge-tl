import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, Consumer, Producer, EachMessagePayload } from 'kafkajs';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Payment } from '../entities/index.js';
import { PaymentStatus, ConsumerAckStatus } from '../common/enums.js';
import { KAFKA_TOPICS, CONSUMER_GROUPS } from '../common/constants.js';
import { PaymentCreatedEvent, PaymentFailedEvent } from '../common/events.js';
import { FraudService } from '../fraud/fraud.service.js';
import { LedgerService } from '../ledger/ledger.service.js';
import { NotifyService } from '../notify/notify.service.js';
import { v4 as uuidv4 } from 'uuid';
// Este servicio centraliza la lógica de consumo de Kafka, con manejo de retries y DLT para los consumidores críticos (fraud y ledger).
@Injectable()
export class KafkaConsumerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(KafkaConsumerService.name);
  private readonly kafka: Kafka;
  private readonly consumers: Consumer[] = [];
  private producer!: Producer;
  private readonly maxRetries: number;

  constructor(
    private readonly configService: ConfigService,
    private readonly fraudService: FraudService,
    private readonly ledgerService: LedgerService,
    private readonly notifyService: NotifyService,
    @InjectRepository(Payment)
    private readonly paymentRepo: Repository<Payment>,
  ) {
    this.kafka = new Kafka({
      clientId: this.configService.get<string>('KAFKA_CLIENT_ID', 'payment-service'),
      brokers: this.configService.get<string>('KAFKA_BROKERS', 'localhost:9092').split(','),
    });
    this.maxRetries = this.configService.get<number>('MAX_RETRIES', 3);
  }

  async onModuleInit(): Promise<void> {
    this.producer = this.kafka.producer();
    await this.producer.connect();

    await this.startConsumer(
      CONSUMER_GROUPS.FRAUD,
      KAFKA_TOPICS.PAYMENT_CREATED,
      (payload) => this.handleFraudConsumer(payload),
    );

    await this.startConsumer(
      CONSUMER_GROUPS.LEDGER,
      KAFKA_TOPICS.PAYMENT_CREATED,
      (payload) => this.handleLedgerConsumer(payload),
    );

    await this.startConsumer(
      CONSUMER_GROUPS.NOTIFY,
      KAFKA_TOPICS.PAYMENT_CREATED,
      (payload) => this.handleNotifyConsumer(payload),
    );

    await this.startConsumer(
      CONSUMER_GROUPS.STATUS_SAGA,
      KAFKA_TOPICS.PAYMENT_CREATED,
      (payload) => this.handleStatusSaga(payload),
    );

    this.logger.log('All Kafka consumers started.');
  }

  async onModuleDestroy(): Promise<void> {
    for (const consumer of this.consumers) {
      await consumer.disconnect();
    }
    await this.producer.disconnect();
  }

  private async startConsumer(
    groupId: string,
    topic: string,
    handler: (payload: EachMessagePayload) => Promise<void>,
  ): Promise<void> {
    const consumer = this.kafka.consumer({ groupId });
    await consumer.connect();
    await consumer.subscribe({ topic, fromBeginning: false });
    await consumer.run({
      eachMessage: async (payload) => {
        try {
          await handler(payload);
        } catch (error) {
          this.logger.error(
            `Error in ${groupId} processing message: ${error instanceof Error ? error.message : error}`,
          );
        }
      },
    });
    this.consumers.push(consumer);
    this.logger.log(`Consumer ${groupId} subscribed to ${topic}`);
  }

  // FraudConsumer — simula una verificación de fraude con retries y DLT.

  private async handleFraudConsumer(payload: EachMessagePayload): Promise<void> {
    const event = this.parseMessage<PaymentCreatedEvent>(payload);
    if (!event) return;

    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        await this.fraudService.processEvent(event);
        return; 
      } catch (error) {
        this.logger.warn(
          `FraudConsumer attempt ${attempt}/${this.maxRetries} failed for event ${event.eventId}: ${error instanceof Error ? error.message : error}`,
        );
        if (attempt === this.maxRetries) {
          await this.emitToDlt(event, `FraudConsumer exhausted ${this.maxRetries} retries`);
          await this.paymentRepo.update(event.paymentId, {
            fraudAck: ConsumerAckStatus.FAILED,
          });
        }
      }
    }
  }

 // LedgerConsumer — simula una escritura contable con retries y DLT.
  private async handleLedgerConsumer(payload: EachMessagePayload): Promise<void> {
    const event = this.parseMessage<PaymentCreatedEvent>(payload);
    if (!event) return;

    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        await this.ledgerService.processEvent(event);
        return;
      } catch (error) {
        this.logger.warn(
          `LedgerConsumer attempt ${attempt}/${this.maxRetries} failed for event ${event.eventId}: ${error instanceof Error ? error.message : error}`,
        );
        if (attempt === this.maxRetries) {
          await this.emitToDlt(event, `LedgerConsumer exhausted ${this.maxRetries} retries`);
          await this.paymentRepo.update(event.paymentId, {
            ledgerAck: ConsumerAckStatus.FAILED,
          });
        }
      }
    }
  }

 // NotifyConsumer — simula una notificación sin retries.
  private async handleNotifyConsumer(payload: EachMessagePayload): Promise<void> {
    const event = this.parseMessage<PaymentCreatedEvent>(payload);
    if (!event) return;

    try {
      await this.notifyService.processEvent(event);
    } catch (error) {
      this.logger.error(
        `NotifyConsumer failed for event ${event.eventId}: ${error instanceof Error ? error.message : error}`,
      );
    }
  }
// StatusSaga — orquesta la transición de estado final basado en los acks de fraud y ledger.
  private async handleStatusSaga(payload: EachMessagePayload): Promise<void> {
    const event = this.parseMessage<PaymentCreatedEvent>(payload);
    if (!event) return;

    await this.delay(2000);

    const payment = await this.paymentRepo.findOne({
      where: { id: event.paymentId },
    });

    if (!payment) {
      this.logger.error(`Status saga: payment ${event.paymentId} not found`);
      return;
    }

   // Solamente proesa pagos en estado PENDING. Si ya fue marcado como FAILED por algún consumidor, no hacemos nada.
    if (payment.status !== PaymentStatus.PENDING) return;

    const fraudDone = payment.fraudAck !== ConsumerAckStatus.PENDING;
    const ledgerDone = payment.ledgerAck !== ConsumerAckStatus.PENDING;

    if (!fraudDone || !ledgerDone) {
      this.logger.log(
        `Status saga: payment ${event.paymentId} still waiting (fraud=${payment.fraudAck}, ledger=${payment.ledgerAck})`,
      );
      return;
    }

    const allSuccess =
      payment.fraudAck === ConsumerAckStatus.SUCCESS &&
      payment.ledgerAck === ConsumerAckStatus.SUCCESS;

    if (allSuccess) {
      await this.paymentRepo.update(event.paymentId, {
        status: PaymentStatus.SETTLED,
      });
      await this.producer.send({
        topic: KAFKA_TOPICS.PAYMENT_SETTLED,
        messages: [
          {
            key: event.paymentId,
            value: JSON.stringify({
              eventId: uuidv4(),
              paymentId: event.paymentId,
              settledAt: new Date().toISOString(),
            }),
          },
        ],
      });
      this.logger.log(`Payment ${event.paymentId} SETTLED`);
    } else {
      await this.paymentRepo.update(event.paymentId, {
        status: PaymentStatus.FAILED,
      });
      await this.producer.send({
        topic: KAFKA_TOPICS.PAYMENT_FAILED,
        messages: [
          {
            key: event.paymentId,
            value: JSON.stringify({
              eventId: uuidv4(),
              paymentId: event.paymentId,
              reason: `Consumer ack failure: fraud=${payment.fraudAck}, ledger=${payment.ledgerAck}`,
              failedAt: new Date().toISOString(),
              originalEvent: event,
            } satisfies PaymentFailedEvent),
          },
        ],
      });
      this.logger.log(`Payment ${event.paymentId} FAILED`);
    }
  }

// Método auxiliar para emitir eventos a la DLT con información de fallo
  private async emitToDlt(
    event: PaymentCreatedEvent,
    reason: string,
  ): Promise<void> {
    this.logger.error(
      `Emitting to DLT: payment ${event.paymentId}, reason: ${reason}`,
    );

    await this.producer.send({
      topic: KAFKA_TOPICS.PAYMENT_CREATED_DLT,
      messages: [
        {
          key: event.paymentId,
          value: JSON.stringify({
            originalEvent: event,
            reason,
            failedAt: new Date().toISOString(),
          }),
        },
      ],
    });
  }

  private parseMessage<T>(payload: EachMessagePayload): T | null {
    try {
      const value = payload.message.value?.toString();
      if (!value) return null;
      return JSON.parse(value) as T;
    } catch {
      this.logger.error('Failed to parse Kafka message');
      return null;
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
