import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ProcessedEvent } from '../../domain/entities/processed-event.entity';
import { Payment } from '../../domain/entities/payment.entity';

@Injectable()
export class LedgerConsumer {
  private readonly logger = new Logger(LedgerConsumer.name);

  constructor(
    @InjectRepository(ProcessedEvent)
    private readonly processedRepo: Repository<ProcessedEvent>,
    @InjectRepository(Payment)
    private readonly paymentRepo: Repository<Payment>,
  ) {}

  async handlePaymentCreated(message: any) {
    const { paymentId, correlationId } = message;

    this.logger.log(`[${correlationId}] Iniciando procesamiento en Ledger para pago: ${paymentId}`);

    try {
      // 1. Lógica de Idempotencia: Verificar si ya se procesó este evento para este consumidor
      const alreadyProcessed = await this.processedRepo.findOneBy({
        eventId: paymentId,
        consumerName: 'ledger_service',
      });

      if (alreadyProcessed) {
        this.logger.warn(`[${correlationId}] Evento ya procesado anteriormente. Omitiendo duplicado.`);
        return;
      }

      // 2. Lógica de Negocio: Actualizar el estado del pago a SETTLED
      // En un entorno real, aquí también se llamarían a servicios de contabilidad/saldos
      await this.paymentRepo.update(paymentId, { status: 'SETTLED' });

      // 3. Registrar el evento como procesado para garantizar la idempotencia en futuros reintentos
      await this.saveProcessedEvent(paymentId, 'ledger_service');
      
      this.logger.log(`[${correlationId}] Ledger actualizado con éxito.`);
    } catch (error: unknown) {
      // Manejo de error con tipado seguro para TypeScript Strict Mode
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      
      this.logger.error(`[${correlationId}] Error en Ledger: ${errorMessage}`);
      
      // 4. Mover a Dead Letter Topic (DLT) tras fallo
      await this.sendToDLT(message);
    }
  }

  private async saveProcessedEvent(eventId: string, consumerName: string) {
    const processed = this.processedRepo.create({ eventId, consumerName });
    await this.processedRepo.save(processed);
  }

  private async sendToDLT(message: any) {
    // Simulación de envío a tópico de error para análisis posterior
    this.logger.error(`Enviando mensaje a DLT (Dead Letter Topic) para auditoría: ${message.paymentId}`);
  }
}