import { Controller } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import { KafkaTopic } from '@contracts/topics';
import { ReceiptEmittedEvent } from '@contracts/events';
import { TransferSagaOrchestrator } from '../saga/transfer-saga.orchestrator';

@Controller()
export class ReceiptEmittedHandler {
  constructor(private readonly orchestrator: TransferSagaOrchestrator) {}

  @EventPattern(KafkaTopic.RECEIPT_EMITTED)
  async handle(@Payload() event: ReceiptEmittedEvent): Promise<void> {
    await this.orchestrator.onReceiptEmitted(event);
  }
}
