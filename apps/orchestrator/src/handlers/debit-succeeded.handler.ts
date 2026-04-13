import { Controller } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import { KafkaTopic } from '@contracts/topics';
import { DebitSucceededEvent } from '@contracts/events';
import { TransferSagaOrchestrator } from '../saga/transfer-saga.orchestrator';

@Controller()
export class DebitSucceededHandler {
  constructor(private readonly orchestrator: TransferSagaOrchestrator) {}

  @EventPattern(KafkaTopic.DEBIT_SUCCEEDED)
  async handle(@Payload() event: DebitSucceededEvent): Promise<void> {
    await this.orchestrator.onDebitSucceeded(event);
  }
}
