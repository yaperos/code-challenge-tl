import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module';
import { KafkaExceptionFilter } from '@common/filters/kafka-exception.filter';
import { LoggingInterceptor } from '@common/interceptors/logging.interceptor';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);

  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.KAFKA,
    options: {
      client: {
        clientId: process.env.KAFKA_CLIENT_ID,
        brokers: (process.env.KAFKA_BROKERS ?? '').split(','),
        retry: { retries: 10, initialRetryTime: 300 },
      },
      consumer: {
        groupId: process.env.KAFKA_CONSUMER_GROUP_QUERY ?? 'query-service-group',
      },
    },
  });

  app.enableShutdownHooks(); // drain in-flight messages before SIGTERM kills the process
  app.useGlobalFilters(new KafkaExceptionFilter());
  app.useGlobalInterceptors(new LoggingInterceptor());

  await app.startAllMicroservices();
  await app.listen(process.env.QUERY_SERVICE_PORT ?? 3005);
}

bootstrap();
