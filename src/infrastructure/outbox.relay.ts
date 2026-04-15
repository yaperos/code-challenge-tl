// src/infrastructure/outbox.relay.ts
@Injectable()
export class OutboxRelay {
  constructor(
    @InjectRepository(OutboxEvent) private outboxRepo: Repository<OutboxEvent>,
    @Inject('KAFKA_PRODUCER') private kafkaProducer: Producer,
  ) {}

  @Cron('*/1 * * * * *') // Polling cada segundo
  async processOutbox() {
    // Usamos SKIP LOCKED para escalabilidad horizontal
    const events = await this.outboxRepo.find({
      where: { status: 'PENDING' },
      lock: { mode: 'pessimistic_write', skipLocked: true },
      take: 10,
    });

    for (const event of events) {
      try {
        await this.kafkaProducer.send({
          topic: event.type,
          messages: [{ value: JSON.stringify(event.payload) }],
        });
        
        event.status = 'PROCESSED';
        await this.outboxRepo.save(event);
      } catch (error) {
        console.error(`Error publicando evento ${event.id}`, error);
      }
    }
  }
}