import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  OutboxEventEntity,
  OutboxEventStatus,
  PaymentEntity,
  PaymentProcessingStepEntity,
  PaymentStatus,
  PaymentStepName,
  PaymentStepStatus,
} from '@app/database';
import { Repository, DataSource } from 'typeorm';
import { randomUUID } from 'crypto';
import { CreatePaymentDto } from '../dto/create-payment.dto';
import { PaymentResponseDto } from '../dto/payment-response.dto';
import { PaymentDetailResponseDto } from '../dto/payment-detail-response.dto';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(PaymentEntity)
    private readonly paymentRepository: Repository<PaymentEntity>,
    @InjectRepository(PaymentProcessingStepEntity)
    private readonly paymentStepRepository: Repository<PaymentProcessingStepEntity>,
  ) {}

  async createPayment(dto: CreatePaymentDto): Promise<PaymentResponseDto> {
    const paymentId = randomUUID();
    const eventId = randomUUID();
    const now = new Date();

    await this.dataSource.transaction(async (manager) => {
      const payment = manager.create(PaymentEntity, {
        id: paymentId,
        countryCode: dto.countryCode.toUpperCase(),
        amountMinor: String(dto.amountMinor),
        currency: dto.currency.toUpperCase(),
        status: PaymentStatus.PENDING,
      });

      await manager.save(payment);

      const steps = [
        manager.create(PaymentProcessingStepEntity, {
          paymentId,
          stepName: PaymentStepName.FRAUD,
          status: PaymentStepStatus.PENDING,
        }),
        manager.create(PaymentProcessingStepEntity, {
          paymentId,
          stepName: PaymentStepName.LEDGER,
          status: PaymentStepStatus.PENDING,
        }),
        manager.create(PaymentProcessingStepEntity, {
          paymentId,
          stepName: PaymentStepName.NOTIFY,
          status: PaymentStepStatus.PENDING,
        }),
      ];

      await manager.save(steps);

      const eventPayload = {
        eventId,
        eventType: 'payment.created.v1',
        occurredAt: now.toISOString(),
        paymentId,
        countryCode: dto.countryCode.toUpperCase(),
        amountMinor: dto.amountMinor,
        currency: dto.currency.toUpperCase(),
      };

      const outboxEvent = manager.create(OutboxEventEntity, {
        eventId,
        aggregateType: 'payment',
        aggregateId: paymentId,
        topic: 'payment.created.v1',
        eventType: 'payment.created.v1',
        payload: eventPayload,
        status: OutboxEventStatus.PENDING,
        attempts: 0,
        lastError: null,
        publishedAt: null,
      });

      await manager.save(outboxEvent);
    });

    return {
      paymentId,
      status: PaymentStatus.PENDING,
    };
  }

  async getPaymentById(paymentId: string): Promise<PaymentDetailResponseDto> {
    const payment = await this.paymentRepository.findOne({
      where: { id: paymentId },
    });

    if (!payment) {
      throw new NotFoundException(`Payment ${paymentId} not found`);
    }

    const steps = await this.paymentStepRepository.find({
      where: { paymentId },
    });

    const fraudStep = steps.find((s) => s.stepName === PaymentStepName.FRAUD);
    const ledgerStep = steps.find((s) => s.stepName === PaymentStepName.LEDGER);
    const notifyStep = steps.find((s) => s.stepName === PaymentStepName.NOTIFY);

    return {
      paymentId: payment.id,
      countryCode: payment.countryCode,
      amountMinor: Number(payment.amountMinor),
      currency: payment.currency,
      status: payment.status,
      steps: {
        fraud: fraudStep?.status ?? PaymentStepStatus.PENDING,
        ledger: ledgerStep?.status ?? PaymentStepStatus.PENDING,
        notify: notifyStep?.status ?? PaymentStepStatus.PENDING,
      },
      createdAt: payment.createdAt,
      updatedAt: payment.updatedAt,
    };
  }
}