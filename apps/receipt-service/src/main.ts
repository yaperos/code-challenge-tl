import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module';
import { KafkaExceptionFilter } from '@common/filters/kafka-exception.filter';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.createMicroservice<MicroserviceOptions>(
    AppModule,
    {
      transport: Transport.KAFKA,
      options: {
        client: {
          clientId: process.env.KAFKA_CLIENT_ID,
          brokers: (process.env.KAFKA_BROKERS ?? '').split(','),
          retry: { retries: 10, initialRetryTime: 300 },
        },
        consumer: {
          groupId: process.env.KAFKA_CONSUMER_GROUP_RECEIPT ?? 'receipt-service-group',
        },
      },
    },
  );

  app.enableShutdownHooks(); // drain in-flight messages before SIGTERM kills the process
  app.useGlobalFilters(new KafkaExceptionFilter());
  await app.listen();
}

bootstrap();
