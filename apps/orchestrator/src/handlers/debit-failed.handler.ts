import { Controller } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import { KafkaTopic } from '@contracts/topics';
import { DebitFailedEvent } from '@contracts/events';
import { TransferSagaOrchestrator } from '../saga/transfer-saga.orchestrator';

@Controller()
export class DebitFailedHandler {
  constructor(private readonly orchestrator: TransferSagaOrchestrator) {}

  @EventPattern(KafkaTopic.DEBIT_FAILED)
  async handle(@Payload() event: DebitFailedEvent): Promise<void> {
    await this.orchestrator.onDebitFailed(event);
  }
}
