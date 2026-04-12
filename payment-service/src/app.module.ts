import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Payment, OutboxEntry, ProcessedEvent } from './entities/index.js';
import { CommonModule } from './common/common.module.js';
import { PaymentModule } from './payment/payment.module.js';
import { KafkaModule } from './kafka/kafka.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        host: config.get<string>('DATABASE_HOST', 'localhost'),
        port: config.get<number>('DATABASE_PORT', 5432),
        username: config.get<string>('DATABASE_USER', 'yape'),
        password: config.get<string>('DATABASE_PASSWORD', 'yape_secret'),
        database: config.get<string>('DATABASE_NAME', 'payments'),
        entities: [Payment, OutboxEntry, ProcessedEvent],
        synchronize: true, 
        logging: false,
      }),
    }),
    CommonModule,
    PaymentModule,
    KafkaModule,
  ],
})
export class AppModule {}
