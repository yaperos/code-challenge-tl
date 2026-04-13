import { NestFactory } from '@nestjs/core';
import { NotifyConsumerModule } from './app.module';

async function bootstrap() {
  await NestFactory.createApplicationContext(NotifyConsumerModule);
}
bootstrap();