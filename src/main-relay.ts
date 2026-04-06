import { NestFactory } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OutboxEventOrmEntity } from './infrastructure/database/entities/outbox-event.orm-entity';
import { PaymentOrmEntity } from './infrastructure/database/entities/payment.orm-entity';
import { LedgerEntryOrmEntity } from './infrastructure/database/entities/ledger-entry.orm-entity';
import { FraudResultOrmEntity } from './infrastructure/database/entities/fraud-result.orm-entity';
import { ConsumerAckOrmEntity } from './infrastructure/database/entities/consumer-ack.orm-entity';
import { OutboxRelayService } from './infrastructure/outbox/outbox-relay.service';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.DB_PORT || '5432', 10),
      username: process.env.DB_USERNAME || 'yape',
      password: process.env.DB_PASSWORD || 'yape_secret',
      database: process.env.DB_NAME || 'yape_payments',
      entities: [
        PaymentOrmEntity,
        OutboxEventOrmEntity,
        LedgerEntryOrmEntity,
        FraudResultOrmEntity,
        ConsumerAckOrmEntity,
      ],
      synchronize: false,
    }),
    TypeOrmModule.forFeature([OutboxEventOrmEntity]),
  ],
  providers: [OutboxRelayService],
})
class RelayModule {}

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(RelayModule);
  const relay = app.get(OutboxRelayService);

  process.on('SIGTERM', async () => {
    console.log('SIGTERM received, shutting down relay...');
    await relay.stop();
    await app.close();
    process.exit(0);
  });

  process.on('SIGINT', async () => {
    console.log('SIGINT received, shutting down relay...');
    await relay.stop();
    await app.close();
    process.exit(0);
  });

  await relay.start();
  console.log('Outbox relay running');
}

bootstrap();
