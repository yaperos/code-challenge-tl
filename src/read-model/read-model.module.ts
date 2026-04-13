import { Module } from '@nestjs/common';
import { TransferStateProjector } from './application/transfer-state.projector';
import { ReadModelQueryService } from './application/read-model-query.service';
import { RedisReadModelCache } from './infrastructure/cache/redis-read-model.cache';
import { TransferReadModelRepository } from './infrastructure/persistence/transfer-read-model.repository';
import { ProjectionEventsConsumer } from './infrastructure/kafka/projection-events.consumer';

@Module({
  providers: [
    TransferStateProjector,
    ReadModelQueryService,
    RedisReadModelCache,
    TransferReadModelRepository,
    ProjectionEventsConsumer,
  ],
  exports: [ReadModelQueryService],
})
export class ReadModelModule {}
