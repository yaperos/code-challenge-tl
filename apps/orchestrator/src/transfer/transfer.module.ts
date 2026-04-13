import { Module } from '@nestjs/common';
import { TransferController } from './transfer.controller';
import { TransferService } from './transfer.service';
import { TransferSagaModule } from '../saga/transfer-saga.module';

@Module({
  imports: [TransferSagaModule],
  controllers: [TransferController],
  providers: [TransferService],
})
export class TransferModule {}
