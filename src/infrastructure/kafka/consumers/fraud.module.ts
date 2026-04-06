import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConsumerAckOrmEntity } from '../../database/entities/consumer-ack.orm-entity';
import { PaymentOrmEntity } from '../../database/entities/payment.orm-entity';
import { OutboxEventOrmEntity } from '../../database/entities/outbox-event.orm-entity';
import { LedgerEntryOrmEntity } from '../../database/entities/ledger-entry.orm-entity';
import { FraudResultOrmEntity } from '../../database/entities/fraud-result.orm-entity';
import { ConsumerAckTypeOrmRepository } from '../../database/repositories/consumer-ack.typeorm.repository';
import { PaymentTypeOrmRepository } from '../../database/repositories/payment.typeorm.repository';
import { OutboxTypeOrmRepository } from '../../database/repositories/outbox.typeorm.repository';
import { LedgerTypeOrmRepository } from '../../database/repositories/ledger.typeorm.repository';
import { FraudResultTypeOrmRepository } from '../../database/repositories/fraud-result.typeorm.repository';
import { TypeOrmUnitOfWork } from '../../database/unit-of-work.typeorm';
import { FraudConsumer } from './fraud.consumer';
import { ProcessFraudUseCase } from '../../../application/use-cases/process-fraud.use-case';
import { HandleDLTUseCase } from '../../../application/use-cases/handle-dlt.use-case';
import { CONSUMER_ACK_REPOSITORY_PORT } from '../../../domain/ports/consumer-ack.repository.port';
import { PAYMENT_REPOSITORY_PORT } from '../../../domain/ports/payment.repository.port';
import { UNIT_OF_WORK } from '../../../domain/ports/unit-of-work.port';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ConsumerAckOrmEntity,
      PaymentOrmEntity,
      OutboxEventOrmEntity,
      LedgerEntryOrmEntity,
      FraudResultOrmEntity,
    ]),
  ],
  providers: [
    FraudConsumer,
    ProcessFraudUseCase,
    HandleDLTUseCase,

    ConsumerAckTypeOrmRepository,
    { provide: CONSUMER_ACK_REPOSITORY_PORT, useExisting: ConsumerAckTypeOrmRepository },

    PaymentTypeOrmRepository,
    { provide: PAYMENT_REPOSITORY_PORT, useExisting: PaymentTypeOrmRepository },

    OutboxTypeOrmRepository,
    LedgerTypeOrmRepository,
    FraudResultTypeOrmRepository,
    TypeOrmUnitOfWork,
    { provide: UNIT_OF_WORK, useExisting: TypeOrmUnitOfWork },
  ],
})
export class FraudModule {}
