import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { KafkaProducer } from '../../kafka/kafka.producer';

@Injectable()
export class OutboxRelayService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxRelayService.name);
  private intervalRef?: ReturnType<typeof setInterval>;
  private isRunning = false;
  private readonly pollIntervalMs: number;

  constructor(
    private readonly dataSource: DataSource,
    private readonly kafkaProducer: KafkaProducer,
    private readonly configService: ConfigService,
  ) {
    this.pollIntervalMs = this.configService.get<number>('SAGA_OUTBOX_POLL_INTERVAL_MS', 200);
  }

  onModuleInit(): void {
    this.intervalRef = setInterval(() => void this.processOutbox(), this.pollIntervalMs);
    this.logger.log(`OutboxRelay started (poll every ${this.pollIntervalMs}ms)`);
  }

  onModuleDestroy(): void {
    if (this.intervalRef) clearInterval(this.intervalRef);
  }

  private async processOutbox(): Promise<void> {
    // Guard contra solapamiento de ciclos: si el ciclo anterior aún no terminó
    // (Kafka lento, DB bajo carga), no iniciamos uno nuevo para evitar publicación
    // duplicada del mismo evento.
    if (this.isRunning) return;
    this.isRunning = true;

    try {
      // FOR UPDATE SKIP LOCKED es clave para escalar horizontalmente:
      // Si se corren múltiples instancias de la app, cada instancia tomará
      // un lote distinto de eventos sin bloquear a las otras.
      // LIMIT 50 evita transacciones largas que bloqueen escrituras concurrentes.
      const events = await this.dataSource.manager.query<Array<{
        id: string;
        topic: string;
        partition_key: string;
        payload: Record<string, unknown>;
      }>>(`
        SELECT id, topic, partition_key, payload
        FROM outbox_events
        WHERE status = 'PENDING'
        ORDER BY created_at ASC
        LIMIT 50
        FOR UPDATE SKIP LOCKED
      `);

      if (!events || events.length === 0) return;

      for (const event of events) {
        try {
          await this.kafkaProducer.publish({
            topic: event.topic,
            key: event.partition_key,
            value: event.payload,
          });

          await this.dataSource.manager.query(
            `UPDATE outbox_events SET status = 'PUBLISHED', published_at = NOW() WHERE id = $1`,
            [event.id],
          );
        } catch (err) {
          this.logger.error({ message: 'Failed to publish outbox event', id: event.id, err });
          await this.dataSource.manager.query(
            `UPDATE outbox_events SET retry_count = retry_count + 1 WHERE id = $1`,
            [event.id],
          );
        }
      }
    } catch (error) {
      this.logger.error({ message: 'Outbox relay cycle error', error });
    } finally {
      this.isRunning = false;
    }
  }
}
