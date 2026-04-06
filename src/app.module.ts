import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PaymentOrmEntity } from './infrastructure/database/entities/payment.orm-entity';
import { OutboxEventOrmEntity } from './infrastructure/database/entities/outbox-event.orm-entity';
import { LedgerEntryOrmEntity } from './infrastructure/database/entities/ledger-entry.orm-entity';
import { FraudResultOrmEntity } from './infrastructure/database/entities/fraud-result.orm-entity';
import { ConsumerAckOrmEntity } from './infrastructure/database/entities/consumer-ack.orm-entity';
import { PaymentTypeOrmRepository } from './infrastructure/database/repositories/payment.typeorm.repository';
import { OutboxTypeOrmRepository } from './infrastructure/database/repositories/outbox.typeorm.repository';
import { ConsumerAckTypeOrmRepository } from './infrastructure/database/repositories/consumer-ack.typeorm.repository';
import { LedgerTypeOrmRepository } from './infrastructure/database/repositories/ledger.typeorm.repository';
import { FraudResultTypeOrmRepository } from './infrastructure/database/repositories/fraud-result.typeorm.repository';
import { TypeOrmUnitOfWork } from './infrastructure/database/unit-of-work.typeorm';
import { StatusAggregatorConsumer } from './infrastructure/kafka/consumers/status-aggregator.consumer';
import { NotifyConsumer } from './infrastructure/kafka/consumers/notify.consumer';
import { PaymentController } from './infrastructure/http/controllers/payment.controller';
import { HealthController } from './infrastructure/http/controllers/health.controller';
import { CreatePaymentUseCase } from './application/use-cases/create-payment.use-case';
import { AggregateStatusUseCase } from './application/use-cases/aggregate-status.use-case';
import { GetPaymentStatusUseCase } from './application/use-cases/get-payment-status.use-case';
import { PAYMENT_REPOSITORY_PORT } from './domain/ports/payment.repository.port';
import { OUTBOX_REPOSITORY_PORT } from './domain/ports/outbox.repository.port';
import { CONSUMER_ACK_REPOSITORY_PORT } from './domain/ports/consumer-ack.repository.port';
import { LEDGER_REPOSITORY_PORT } from './domain/ports/ledger.repository.port';
import { FRAUD_RESULT_REPOSITORY_PORT } from './domain/ports/fraud-result.repository.port';
import { UNIT_OF_WORK } from './domain/ports/unit-of-work.port';
import { FraudModule } from './infrastructure/kafka/consumers/fraud.module';
import { LedgerModule } from './infrastructure/kafka/consumers/ledger.module';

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
    TypeOrmModule.forFeature([
      PaymentOrmEntity,
      OutboxEventOrmEntity,
      ConsumerAckOrmEntity,
      LedgerEntryOrmEntity,
      FraudResultOrmEntity,
    ]),
    FraudModule,
    LedgerModule,
  ],
  controllers: [PaymentController, HealthController],
  providers: [
    // Repositories
    PaymentTypeOrmRepository,
    OutboxTypeOrmRepository,
    ConsumerAckTypeOrmRepository,
    LedgerTypeOrmRepository,
    FraudResultTypeOrmRepository,

    // Port bindings
    {
      provide: PAYMENT_REPOSITORY_PORT,
      useExisting: PaymentTypeOrmRepository,
    },
    {
      provide: OUTBOX_REPOSITORY_PORT,
      useExisting: OutboxTypeOrmRepository,
    },
    {
      provide: CONSUMER_ACK_REPOSITORY_PORT,
      useExisting: ConsumerAckTypeOrmRepository,
    },
    {
      provide: LEDGER_REPOSITORY_PORT,
      useExisting: LedgerTypeOrmRepository,
    },
    {
      provide: FRAUD_RESULT_REPOSITORY_PORT,
      useExisting: FraudResultTypeOrmRepository,
    },

    // Unit of Work
    TypeOrmUnitOfWork,
    {
      provide: UNIT_OF_WORK,
      useExisting: TypeOrmUnitOfWork,
    },

    // Use Cases
    CreatePaymentUseCase,
    AggregateStatusUseCase,
    GetPaymentStatusUseCase,

    // Consumers
    StatusAggregatorConsumer,
    NotifyConsumer,
  ],
})
export class AppModule {}
