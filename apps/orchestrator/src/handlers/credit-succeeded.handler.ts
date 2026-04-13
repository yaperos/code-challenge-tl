import { Controller } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import { KafkaTopic } from '@contracts/topics';
import { CreditSucceededEvent } from '@contracts/events';
import { TransferSagaOrchestrator } from '../saga/transfer-saga.orchestrator';

@Controller()
export class CreditSucceededHandler {
  constructor(private readonly orchestrator: TransferSagaOrchestrator) {}

  @EventPattern(KafkaTopic.CREDIT_SUCCEEDED)
  async handle(@Payload() event: CreditSucceededEvent): Promise<void> {
    await this.orchestrator.onCreditSucceeded(event);
  }
}
