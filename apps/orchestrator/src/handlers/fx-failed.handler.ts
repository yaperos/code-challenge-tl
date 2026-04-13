import { Controller } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import { KafkaTopic } from '@contracts/topics';
import { FxFailedEvent } from '@contracts/events';
import { TransferSagaOrchestrator } from '../saga/transfer-saga.orchestrator';

@Controller()
export class FxFailedHandler {
  constructor(private readonly orchestrator: TransferSagaOrchestrator) {}

  @EventPattern(KafkaTopic.FX_FAILED)
  async handle(@Payload() event: FxFailedEvent): Promise<void> {
    await this.orchestrator.onFxFailed(event);
  }
}
