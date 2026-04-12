import { Module, Global } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProcessedEvent } from '../entities/index.js';
import { IdempotencyService } from './idempotency.service.js';

@Global()
@Module({
  imports: [TypeOrmModule.forFeature([ProcessedEvent])],
  providers: [IdempotencyService],
  exports: [IdempotencyService],
})
export class CommonModule {}
