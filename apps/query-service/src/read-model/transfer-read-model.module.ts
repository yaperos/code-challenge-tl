import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TransferReadModelEntity } from './transfer-read-model.entity';
import { TransferReadModelRepository } from './transfer-read-model.repository';

@Module({
  imports: [TypeOrmModule.forFeature([TransferReadModelEntity])],
  providers: [TransferReadModelRepository],
  exports: [TransferReadModelRepository],
})
export class TransferReadModelModule {}
