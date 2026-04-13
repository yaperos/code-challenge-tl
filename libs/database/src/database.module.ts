import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { getTypeOrmConfig } from './config/typeorm.config';

@Global()
@Module({
  imports: [TypeOrmModule.forRoot(getTypeOrmConfig())],
  exports: [TypeOrmModule],
})
export class DatabaseModule {}