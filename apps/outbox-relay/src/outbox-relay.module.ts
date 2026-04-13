import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { RelayModule } from './relay/relay.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    RelayModule,
  ],
})
export class OutboxRelayModule {}