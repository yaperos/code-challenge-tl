import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { FraudModule } from './fraud/fraud.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    FraudModule,
  ],
})
export class FraudConsumerModule {}