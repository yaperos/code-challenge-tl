import { NestFactory } from '@nestjs/core';
import { FraudConsumerModule } from './app.module';

async function bootstrap() {
  await NestFactory.createApplicationContext(FraudConsumerModule);
}
bootstrap();