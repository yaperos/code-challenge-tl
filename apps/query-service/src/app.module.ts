import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { TransferReadModelEntity } from './read-model/transfer-read-model.entity';
import { TransferReadModelModule } from './read-model/transfer-read-model.module';
import { ProjectionModule } from './projections/projection.module';
import { TransferQueryModule } from './query/transfer-query.module';

@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'postgres',
      host: process.env.POSTGRES_HOST,
      port: parseInt(process.env.POSTGRES_PORT ?? '5432'),
      username: process.env.POSTGRES_USER,
      password: process.env.POSTGRES_PASSWORD,
      database: process.env.POSTGRES_DB,
      entities: [TransferReadModelEntity],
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
            groupId: process.env.KAFKA_CONSUMER_GROUP_QUERY ?? 'query-service-group',
          },
        },
      },
    ]),
    TransferReadModelModule,
    ProjectionModule,
    TransferQueryModule,
  ],
})
export class AppModule {}
