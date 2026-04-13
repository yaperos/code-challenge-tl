import { Module } from '@nestjs/common';
import { TransferQueryController } from './transfer-query.controller';
import { TransferQueryService } from './transfer-query.service';
import { TransferReadModelModule } from '../read-model/transfer-read-model.module';

@Module({
  imports: [TransferReadModelModule],
  controllers: [TransferQueryController],
  providers: [TransferQueryService],
})
export class TransferQueryModule {}
