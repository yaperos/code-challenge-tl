import { Controller, Logger } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import { KafkaTopic } from '@contracts/topics';
import { TransferUpdatedEvent } from '@contracts/events';
import { TransferReadModelRepository } from '../read-model/transfer-read-model.repository';
import { TransferReadModelEntity, TransferReadStatus } from '../read-model/transfer-read-model.entity';

// Maps orchestrator SagaState strings to query-side read status.
const stateToStatus: Record<string, TransferReadStatus> = {
  PENDING:      TransferReadStatus.PENDING,
  DEBITED:      TransferReadStatus.DEBITED,
  CREDITED:     TransferReadStatus.CREDITED,
  FX_SETTLED:   TransferReadStatus.FX_SETTLED,
  COMPLETED:    TransferReadStatus.COMPLETED,
  COMPENSATING: TransferReadStatus.COMPENSATING,
  AMBIGUOUS:    TransferReadStatus.AMBIGUOUS,
  FAILED:       TransferReadStatus.FAILED,
};

@Controller()
export class TransferProjectionHandler {
  private readonly logger = new Logger(TransferProjectionHandler.name);

  constructor(private readonly readModelRepo: TransferReadModelRepository) {}

  @EventPattern(KafkaTopic.TRANSFER_UPDATED)
  async onTransferUpdated(@Payload() event: TransferUpdatedEvent): Promise<void> {
    try {
      const existing = await this.readModelRepo.findBySagaId(event.sagaId);
      const model = existing ?? new TransferReadModelEntity();

      model.sagaId          = event.sagaId;
      model.status          = stateToStatus[event.state] ?? TransferReadStatus.PENDING;
      model.debitWalletId   = event.debitWalletId;
      model.creditWalletId  = event.creditWalletId;
      model.amount          = event.amount;
      model.currency        = event.currency;
      model.fxRate          = event.fxRate;
      model.receiptId       = event.receiptId;
      model.failureReason   = event.failureReason;
      model.eventVersion    = (model.eventVersion ?? 0) + 1;

      await this.readModelRepo.upsert(model);
    } catch (error) {
      this.logger.error(`Projection failed for saga ${event.sagaId}`, error);
      throw error;
    }
  }
}
