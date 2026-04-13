import { Controller } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import { KafkaTopic } from '@contracts/topics';
import { FxAmbiguousEvent } from '@contracts/events';
import { TransferSagaOrchestrator } from '../saga/transfer-saga.orchestrator';

@Controller()
export class FxAmbiguousHandler {
  constructor(private readonly orchestrator: TransferSagaOrchestrator) {}

  @EventPattern(KafkaTopic.FX_AMBIGUOUS)
  async handle(@Payload() event: FxAmbiguousEvent): Promise<void> {
    await this.orchestrator.onFxAmbiguous(event);
  }
}
