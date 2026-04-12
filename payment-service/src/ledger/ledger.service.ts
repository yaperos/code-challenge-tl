import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Payment } from '../entities/index.js';
import { ConsumerAckStatus } from '../common/enums.js';
import { IdempotencyService } from '../common/idempotency.service.js';
import { PaymentCreatedEvent } from '../common/events.js';

const CONSUMER_NAME = 'LedgerConsumer';

@Injectable()
export class LedgerService {
  private readonly logger = new Logger(LedgerService.name);

  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepo: Repository<Payment>,
    private readonly idempotencyService: IdempotencyService,
  ) {}

 //proceso de eventos de ledger con lógica de escritura contable y manejo de idempotencia
  async processEvent(event: PaymentCreatedEvent): Promise<void> {
    const { eventId, paymentId } = event;

      // Validacion de idempotencia — si el evento ya fue procesado, se omite
    if (await this.idempotencyService.isAlreadyProcessed(eventId, CONSUMER_NAME)) {
      this.logger.warn(`Event ${eventId} already processed by ${CONSUMER_NAME}. Skipping.`);
      return;
    }

    // --- Escritura contable de doble entrada (simplificada) ---
    this.logger.log(
      `Ledger: DEBIT sender=${event.senderId} amount=${event.amount} ${event.currency}`,
    );
    this.logger.log(
      `Ledger: CREDIT receiver=${event.receiverId} amount=${event.amount} ${event.currency}`,
    );

    // Actualizar el estado de reconocimiento contable en el pago
    await this.paymentRepo.update(paymentId, {
      ledgerAck: ConsumerAckStatus.SUCCESS,
    });

    // Marcar el evento como procesado (idempotencia)
    await this.idempotencyService.markAsProcessed(eventId, CONSUMER_NAME);

    this.logger.log(`Payment ${paymentId}: ledger entries written.`);
  }
}
