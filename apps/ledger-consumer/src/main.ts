import { NestFactory } from '@nestjs/core';
import { LedgerConsumerModule } from './app.module';

async function bootstrap() {
  await NestFactory.createApplicationContext(LedgerConsumerModule);
}
bootstrap();