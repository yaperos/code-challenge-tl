import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConsumerAckOrmEntity } from '../../database/entities/consumer-ack.orm-entity';
import { LedgerEntryOrmEntity } from '../../database/entities/ledger-entry.orm-entity';
import { PaymentOrmEntity } from '../../database/entities/payment.orm-entity';
import { OutboxEventOrmEntity } from '../../database/entities/outbox-event.orm-entity';
import { ConsumerAckTypeOrmRepository } from '../../database/repositories/consumer-ack.typeorm.repository';
import { LedgerTypeOrmRepository } from '../../database/repositories/ledger.typeorm.repository';
import { PaymentTypeOrmRepository } from '../../database/repositories/payment.typeorm.repository';
import { OutboxTypeOrmRepository } from '../../database/repositories/outbox.typeorm.repository';
import { FraudResultTypeOrmRepository } from '../../database/repositories/fraud-result.typeorm.repository';
import { FraudResultOrmEntity } from '../../database/entities/fraud-result.orm-entity';
import { TypeOrmUnitOfWork } from '../../database/unit-of-work.typeorm';
import { LedgerConsumer } from './ledger.consumer';
import { ProcessLedgerUseCase } from '../../../application/use-cases/process-ledger.use-case';
import { HandleDLTUseCase } from '../../../application/use-cases/handle-dlt.use-case';
import { CONSUMER_ACK_REPOSITORY_PORT } from '../../../domain/ports/consumer-ack.repository.port';
import { LEDGER_REPOSITORY_PORT } from '../../../domain/ports/ledger.repository.port';
import { PAYMENT_REPOSITORY_PORT } from '../../../domain/ports/payment.repository.port';
import { UNIT_OF_WORK } from '../../../domain/ports/unit-of-work.port';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ConsumerAckOrmEntity,
      LedgerEntryOrmEntity,
      PaymentOrmEntity,
      OutboxEventOrmEntity,
      FraudResultOrmEntity,
    ]),
  ],
  providers: [
    LedgerConsumer,
    ProcessLedgerUseCase,
    HandleDLTUseCase,

    ConsumerAckTypeOrmRepository,
    { provide: CONSUMER_ACK_REPOSITORY_PORT, useExisting: ConsumerAckTypeOrmRepository },

    LedgerTypeOrmRepository,
    { provide: LEDGER_REPOSITORY_PORT, useExisting: LedgerTypeOrmRepository },

    PaymentTypeOrmRepository,
    { provide: PAYMENT_REPOSITORY_PORT, useExisting: PaymentTypeOrmRepository },

    OutboxTypeOrmRepository,
    FraudResultTypeOrmRepository,
    TypeOrmUnitOfWork,
    { provide: UNIT_OF_WORK, useExisting: TypeOrmUnitOfWork },
  ],
})
export class LedgerModule {}
