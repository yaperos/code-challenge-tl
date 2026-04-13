import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { TransferSagaEntity } from './transfer-saga.entity';
import { TransferSagaRepository } from './transfer-saga.repository';
import { TransferSagaOrchestrator } from './transfer-saga.orchestrator';

@Module({
  imports: [
    TypeOrmModule.forFeature([TransferSagaEntity]),
    ClientsModule.register([
      {
        name: 'KAFKA_CLIENT',
        transport: Transport.KAFKA,
        options: {
          client: {
            clientId: process.env.KAFKA_CLIENT_ID,
            brokers: (process.env.KAFKA_BROKERS ?? '').split(','),
            retry: { retries: 10, initialRetryTime: 300 },
          },
          consumer: {
            groupId: process.env.KAFKA_CONSUMER_GROUP_ORCHESTRATOR ?? 'orchestrator-group',
          },
          producerOnlyMode: true,
        },
      },
    ]),
  ],
  providers: [TransferSagaRepository, TransferSagaOrchestrator],
  exports: [TransferSagaOrchestrator, TransferSagaRepository],
})
export class TransferSagaModule {}
