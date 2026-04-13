import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ReceiptEntity } from './receipt.entity';
import { ReceiptService } from './receipt.service';

@Module({
  imports: [TypeOrmModule.forFeature([ReceiptEntity])],
  providers: [ReceiptService],
  exports: [ReceiptService],
})
export class ReceiptModule {}
