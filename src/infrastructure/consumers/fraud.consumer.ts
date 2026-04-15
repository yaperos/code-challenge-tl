import { Injectable, Logger, Inject } from '@nestjs/common';
import { ClientKafka } from '@nestjs/microservices';
import { lastValueFrom } from 'rxjs';

@Injectable()
export class FraudConsumer {
  private readonly logger = new Logger(FraudConsumer.name);

  constructor(
    // Inyectamos el cliente de Kafka configurado en tu módulo
    @Inject('PAYMENT_SERVICE') private readonly kafkaClient: ClientKafka,
  ) {}

  async handlePaymentCreated(message: any) {
    const { paymentId, amount, correlationId } = message;

    this.logger.log(`[${correlationId}] Validando fraude para pago: ${paymentId}`);

    // Lógica de negocio: montos mayores a 10,000 se consideran fraude
    const status = amount > 10000 ? 'FRAUD_REJECTED' : 'FRAUD_APPROVED';

    try {
      // Emitimos el veredicto mediante el cliente de Kafka
      await lastValueFrom(
        this.kafkaClient.emit('payment.fraud.validated', {
          paymentId,
          status,
          correlationId,
        })
      );

      this.logger.log(`[${correlationId}] Veredicto de fraude enviado: ${status}`);
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`[${correlationId}] Error enviando veredicto: ${errorMessage}`);
    }
  }
}