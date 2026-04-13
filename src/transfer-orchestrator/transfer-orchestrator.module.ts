import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TransferEntity } from './domain/entities/transfer.entity';
import { SagaInstanceEntity } from './domain/entities/saga-instance.entity';
import { TransferOrchestratorService } from './application/services/transfer-orchestrator.service';
import { OrchestratorEventsConsumer } from './infrastructure/orchestrator-events.consumer';
import { TransferController } from './api/transfer.controller';
import { ReadModelModule } from '../read-model/read-model.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([TransferEntity, SagaInstanceEntity]),
    ReadModelModule,
  ],
  providers: [TransferOrchestratorService, OrchestratorEventsConsumer],
  controllers: [TransferController],
})
export class TransferOrchestratorModule {}
