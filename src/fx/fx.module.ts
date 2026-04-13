import { Module } from '@nestjs/common';
import { SettleFXHandler } from './application/handlers/settle-fx.handler';
import { FxCommandsConsumer } from './infrastructure/fx-commands.consumer';

@Module({
  providers: [SettleFXHandler, FxCommandsConsumer],
})
export class FxModule {}
