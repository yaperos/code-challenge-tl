import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Payment } from '../entities/index.js';
import { FraudService } from './fraud.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Payment])],
  providers: [FraudService],
  exports: [FraudService],
})
export class FraudModule {}
