import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { WalletEntity } from './wallet/wallet.entity';
import { WalletOperationEntity } from './wallet/wallet-operation.entity';
import { WalletModule } from './wallet/wallet.module';
import { WalletEventProducer } from './producers/wallet-event.producer';
import { DebitWalletConsumer } from './consumers/debit-wallet.consumer';
import { CreditWalletConsumer } from './consumers/credit-wallet.consumer';
import { ReverseDebitConsumer } from './consumers/reverse-debit.consumer';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.POSTGRES_HOST,
      port: parseInt(process.env.POSTGRES_PORT ?? '5432'),
      username: process.env.POSTGRES_USER,
      password: process.env.POSTGRES_PASSWORD,
      database: process.env.POSTGRES_DB,
      entities: [WalletEntity, WalletOperationEntity],
      synchronize: process.env.NODE_ENV !== 'production',
    }),
    ClientsModule.register([
      {
        name: 'KAFKA_CLIENT',
        transport: Transport.KAFKA,
        options: {
          client: {
            clientId: process.env.KAFKA_CLIENT_ID,
            brokers: (process.env.KAFKA_BROKERS ?? '').split(','),
          },
          consumer: {
            groupId: process.env.KAFKA_CONSUMER_GROUP_WALLET ?? 'wallet-service-group',
          },
          producerOnlyMode: true,
        },
      },
    ]),
    WalletModule,
  ],
  controllers: [DebitWalletConsumer, CreditWalletConsumer, ReverseDebitConsumer],
  providers: [WalletEventProducer],
})
export class AppModule {}
