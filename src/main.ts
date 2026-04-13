import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import { AppModule } from './app.module';
import { KafkaConsumerFactory } from './kafka/kafka-consumer.factory';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, { bufferLogs: true });

  // Validación automática de DTOs
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.enableCors();
  app.setGlobalPrefix('api/v1');

  const port = process.env['PORT'] ?? 3000;
  await app.listen(port);

  // Asegurar tópicos en background, no bloqueante
  const consumerFactory = app.get(KafkaConsumerFactory);
  consumerFactory.ensureTopicsExist()
    .then(() => logger.log('Kafka topics ensured'))
    .catch((err: unknown) => logger.warn(`Kafka topic creation deferred: ${String(err)}`))
  logger.log(`🚀 Yape Transfer Service running on port ${port}`);
  logger.log(`📖 API prefix: /api/v1`);
  logger.log(`💡 Redpanda Console: http://localhost:8080`);
}

bootstrap().catch((err: unknown) => {
  console.error('Bootstrap failed', err);
  process.exit(1);
});
