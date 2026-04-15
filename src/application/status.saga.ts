// src/application/status.saga.ts
@Injectable()
export class StatusSaga {
  constructor(private payRepo: Repository<Payment>) {}

  // Escucha cuando el fraude y el ledger terminan
  async handleValidationResponse(message: any) {
    const { paymentId, status, correlationId } = message;

    const payment = await this.payRepo.findOneBy({ id: paymentId });
    if (!payment) return;

    // Lógica de transición de estados
    if (status === 'FRAUD_APPROVED' && payment.status === 'PENDING') {
      // Si el fraude aprueba, aún esperamos al Ledger o actualizamos a intermedio
      payment.status = 'PROCESSING'; 
    } else if (status === 'FRAUD_REJECTED') {
      payment.status = 'FAILED';
    } else if (status === 'LEDGER_SUCCESS' && payment.status === 'PROCESSING') {
      payment.status = 'SETTLED'; // ¡Éxito final!
    }

    await this.payRepo.save(payment);
  }
}