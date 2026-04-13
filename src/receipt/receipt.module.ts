import { Module } from '@nestjs/common';
import { EmitReceiptHandler } from './application/handlers/emit-receipt.handler';
import { ReceiptCommandsConsumer } from './infrastructure/receipt-commands.consumer';

@Module({
  providers: [EmitReceiptHandler, ReceiptCommandsConsumer],
})
export class ReceiptModule {}
