// src/application/payment.service.ts
@Injectable()
export class PaymentService {
  constructor(
    private dataSource: DataSource,
    @InjectRepository(Payment) private payRepo: Repository<Payment>,
  ) {}

  async createPayment(amount: number) {
    return await this.dataSource.transaction(async (manager) => {
      // 1. Crear el pago
      const payment = manager.create(Payment, { amount, status: 'PENDING' });
      const savedPayment = await manager.save(payment);

      // 2. Crear el evento en el Outbox (Atomicidad)
      const outboxEntry = manager.create(OutboxEvent, {
        type: 'payment.created.v1',
        payload: { 
          paymentId: savedPayment.id, 
          amount,
          correlationId: crypto.randomUUID() // Para Observabilidad
        },
      });
      await manager.save(outboxEntry);

      return savedPayment;
    });
  }
}