import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TransferSagaEntity } from './saga/transfer-saga.entity';
import { TransferSagaModule } from './saga/transfer-saga.module';
import { TransferModule } from './transfer/transfer.module';
import { DebitSucceededHandler } from './handlers/debit-succeeded.handler';
import { DebitFailedHandler } from './handlers/debit-failed.handler';
import { CreditSucceededHandler } from './handlers/credit-succeeded.handler';
import { CreditFailedHandler } from './handlers/credit-failed.handler';
import { FxSettledHandler } from './handlers/fx-settled.handler';
import { FxFailedHandler } from './handlers/fx-failed.handler';
import { FxAmbiguousHandler } from './handlers/fx-ambiguous.handler';
import { ReceiptEmittedHandler } from './handlers/receipt-emitted.handler';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.POSTGRES_HOST,
      port: parseInt(process.env.POSTGRES_PORT ?? '5432'),
      username: process.env.POSTGRES_USER,
      password: process.env.POSTGRES_PASSWORD,
      database: process.env.POSTGRES_DB,
      entities: [TransferSagaEntity],
      synchronize: process.env.NODE_ENV !== 'production',
    }),
    TransferSagaModule,
    TransferModule,
  ],
  controllers: [
    DebitSucceededHandler,
    DebitFailedHandler,
    CreditSucceededHandler,
    CreditFailedHandler,
    FxSettledHandler,
    FxFailedHandler,
    FxAmbiguousHandler,
    ReceiptEmittedHandler,
  ],
})
export class AppModule {}
