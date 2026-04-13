import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NotifyModule } from './notify/notify.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    NotifyModule,
  ],
})
export class NotifyConsumerModule {}