import { Module } from '@nestjs/common';
import { TransferProjectionHandler } from './transfer-projection.handler';
import { TransferReadModelModule } from '../read-model/transfer-read-model.module';

@Module({
  imports: [TransferReadModelModule],
  controllers: [TransferProjectionHandler],
})
export class ProjectionModule {}
