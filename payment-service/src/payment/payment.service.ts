import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { Payment, OutboxEntry } from '../entities/index.js';
import { PaymentStatus } from '../common/enums.js';
import { KAFKA_TOPICS } from '../common/constants.js';
import { PaymentCreatedEvent } from '../common/events.js';
import { CreatePaymentDto } from './dto/create-payment.dto.js';

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);

  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepo: Repository<Payment>,
    private readonly dataSource: DataSource,
  ) {}


  async createPayment(dto: CreatePaymentDto): Promise<Payment> {
    const eventId = uuidv4();

    return this.dataSource.transaction(async (manager) => {
      // 1. Crear pago con estado PENDING
      const payment = manager.create(Payment, {
        amount: dto.amount,
        currency: dto.currency,
        sourceCountry: dto.sourceCountry,
        destinationCountry: dto.destinationCountry,
        senderId: dto.senderId,
        receiverId: dto.receiverId,
        status: PaymentStatus.PENDING,
      });
// 2. Guardar pago y outbox entry en la misma transacción
      const savedPayment = await manager.save(Payment, payment);

      const event: PaymentCreatedEvent = {
        eventId,
        paymentId: savedPayment.id,
        amount: savedPayment.amount,
        currency: savedPayment.currency,
        sourceCountry: savedPayment.sourceCountry,
        destinationCountry: savedPayment.destinationCountry,
        senderId: savedPayment.senderId,
        receiverId: savedPayment.receiverId,
        createdAt: savedPayment.createdAt.toISOString(),
      };

      const outboxEntry = manager.create(OutboxEntry, {
        aggregateId: savedPayment.id,
        eventType: 'payment.created',
        topic: KAFKA_TOPICS.PAYMENT_CREATED,
        payload: event as unknown as Record<string, unknown>,
        published: false,
      });

      await manager.save(OutboxEntry, outboxEntry);

      this.logger.log(
        `Payment ${savedPayment.id} created with outbox entry. Awaiting relay.`,
      );
// 3. Retornar el pago creado
      return savedPayment;
    });
  }

  async findById(id: string): Promise<Payment | null> {
    return this.paymentRepo.findOne({ where: { id } });
  }
}
