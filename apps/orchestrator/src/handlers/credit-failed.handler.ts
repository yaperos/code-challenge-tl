import { Controller } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import { KafkaTopic } from '@contracts/topics';
import { CreditFailedEvent } from '@contracts/events';
import { TransferSagaOrchestrator } from '../saga/transfer-saga.orchestrator';

@Controller()
export class CreditFailedHandler {
  constructor(private readonly orchestrator: TransferSagaOrchestrator) {}

  @EventPattern(KafkaTopic.CREDIT_FAILED)
  async handle(@Payload() event: CreditFailedEvent): Promise<void> {
    await this.orchestrator.onCreditFailed(event);
  }
}
