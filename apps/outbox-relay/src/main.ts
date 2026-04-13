import { NestFactory } from '@nestjs/core';
import { OutboxRelayModule } from './outbox-relay.module';

async function bootstrap() {
  await NestFactory.createApplicationContext(OutboxRelayModule);
}
bootstrap();