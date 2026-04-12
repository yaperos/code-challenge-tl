import { Kafka, Producer } from 'kafkajs';
import { Client } from 'pg';


const POLL_INTERVAL_MS = 1000;
const BATCH_SIZE = 100;

async function main(): Promise<void> {
  console.log('[OutboxRelay] Starting outbox relay process...');
// PostgreSQL configuracion
  const pgClient = new Client({
    host: process.env['DATABASE_HOST'] ?? 'localhost',
    port: parseInt(process.env['DATABASE_PORT'] ?? '5432', 10),
    user: process.env['DATABASE_USER'] ?? 'yape',
    password: process.env['DATABASE_PASSWORD'] ?? 'yape_secret',
    database: process.env['DATABASE_NAME'] ?? 'payments',
  });
// Kafka configuracion
  const kafka = new Kafka({
    clientId: 'outbox-relay',
    brokers: (process.env['KAFKA_BROKERS'] ?? 'localhost:9092').split(','),
  });
// Crear productor Kafka
  const producer: Producer = kafka.producer();
// Conectar a PostgreSQL y Kafka
  await pgClient.connect();
  console.log('[OutboxRelay] Connected to PostgreSQL.');

  await producer.connect();
  console.log('[OutboxRelay] Connected to Kafka.');
// Graceful  apagago
  const shutdown = async (): Promise<void> => {
    console.log('[OutboxRelay] Shutting down...');
    await producer.disconnect();
    await pgClient.end();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  
  while (true) {
    try {
      await pollAndPublish(pgClient, producer);
    } catch (error) {
      console.error('[OutboxRelay] Error during poll cycle:', error);
    }

    await delay(POLL_INTERVAL_MS);
  }
}

async function pollAndPublish(
  pgClient: Client,
  producer: Producer,
): Promise<void> {
// Obtener entradas no publicadas con bloqueo para evitar procesamiento concurrente
  const result = await pgClient.query(
    `SELECT id, aggregate_id, event_type, topic, payload, created_at
     FROM outbox
     WHERE published = false
     ORDER BY created_at ASC
     LIMIT $1
     FOR UPDATE SKIP LOCKED`,
    [BATCH_SIZE],
  );

  if (result.rows.length === 0) return;

  console.log(
    `[OutboxRelay] Found ${result.rows.length} unpublished entries.`,
  );

  for (const row of result.rows) {
    try {
      await producer.send({
        topic: row.topic,
        messages: [
          {
            key: row.aggregate_id,
            value: JSON.stringify(row.payload),
          },
        ],
      });

      // Marcar como publicado
      await pgClient.query(
        `UPDATE outbox SET published = true, published_at = NOW() WHERE id = $1`,
        [row.id],
      );

      console.log(
        `[OutboxRelay] Published event ${row.id} (${row.event_type}) to ${row.topic}`,
      );
    } catch (error) {
      console.error(
        `[OutboxRelay] Failed to publish event ${row.id}:`,
        error,
      );
      // En caso de fallo, la entrada permanece no publicada y se reintentará en el siguiente ciclo
    }
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

main().catch((error) => {
  console.error('[OutboxRelay] Fatal error:', error);
  process.exit(1);
});
