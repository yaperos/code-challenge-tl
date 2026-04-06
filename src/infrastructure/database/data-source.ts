import { DataSource } from 'typeorm';
import { PaymentOrmEntity } from './entities/payment.orm-entity';
import { OutboxEventOrmEntity } from './entities/outbox-event.orm-entity';
import { LedgerEntryOrmEntity } from './entities/ledger-entry.orm-entity';
import { FraudResultOrmEntity } from './entities/fraud-result.orm-entity';
import { ConsumerAckOrmEntity } from './entities/consumer-ack.orm-entity';

export const AppDataSource = new DataSource({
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
  logging: process.env.DB_LOGGING === 'true',
});
