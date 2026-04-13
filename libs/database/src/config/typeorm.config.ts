import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import {
  DeadLetterEventEntity,
  LedgerEntryEntity,
  OutboxEventEntity,
  PaymentEntity,
  PaymentProcessingStepEntity,
  ProcessedEventEntity,
} from '../entities';

export const getTypeOrmConfig = (): TypeOrmModuleOptions => ({
  type: 'postgres',
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5433),
  username: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  database: process.env.DB_NAME || 'payments_db',
  entities: [
    PaymentEntity,
    OutboxEventEntity,
    PaymentProcessingStepEntity,
    ProcessedEventEntity,
    LedgerEntryEntity,
    DeadLetterEventEntity,
  ],
  synchronize: true,
  logging: true,
});