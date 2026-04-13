import { Module } from '@nestjs/common';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { FxModule } from './fx/fx.module';
import { SettleFxConsumer } from './consumers/settle-fx.consumer';

@Module({
  imports: [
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
            groupId: process.env.KAFKA_CONSUMER_GROUP_FX ?? 'fx-service-group',
          },
          producerOnlyMode: true,
        },
      },
    ]),
    FxModule,
  ],
  controllers: [SettleFxConsumer],
})
export class AppModule {}
