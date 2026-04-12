import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Payment } from '../entities/index.js';
import { LedgerService } from './ledger.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Payment])],
  providers: [LedgerService],
  exports: [LedgerService],
})
export class LedgerModule {}
