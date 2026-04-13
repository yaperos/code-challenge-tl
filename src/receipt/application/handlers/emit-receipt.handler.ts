import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { OutboxRepository } from '../../../common/outbox/outbox.repository';
import { ProcessedEventsRepository } from '../../../common/idempotency/processed-events.repository';
import { buildEventMetadata } from '../../../common/events/base.event';
import { TOPICS } from '../../../kafka/topics.constants';

export interface EmitReceiptCommand {
  commandId: string;
  transferId: string;
  country: string;
  correlationId: string;
}

@Injectable()
export class EmitReceiptHandler {
  private readonly logger = new Logger(EmitReceiptHandler.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly outboxRepository: OutboxRepository,
    private readonly processedEventsRepository: ProcessedEventsRepository,
  ) {}

  async handle(command: EmitReceiptCommand): Promise<void> {
    this.logger.log({
      message: 'EmitReceipt command received',
      transferId: command.transferId,
    });

    const alreadyProcessed = await this.processedEventsRepository.checkAndMark(
      command.commandId,
      'receipt-handler',
    );
    if (alreadyProcessed) {
      this.logger.warn({ message: 'Duplicate receipt command ignored', commandId: command.commandId });
      return;
    }

    const receiptId = uuidv4();

    await this.dataSource.transaction(async (manager) => {
      const event = {
        ...buildEventMetadata({
          sagaId: command.transferId,
          country: command.country,
          causationId: command.commandId,
          correlationId: command.correlationId,
          eventType: 'ReceiptEmitted',
        }),
        payload: {
          transferId: command.transferId,
          receiptId,
          receiptUrl: `https://receipts.yape.com.pe/${command.transferId}`,
          channel: 'IN_APP',
          deliveredTo: command.correlationId,
        },
      };

      await this.outboxRepository.save(
        { topic: TOPICS.EVENTS.RECEIPT_EMITTED, key: command.transferId, payload: event as unknown as Record<string, unknown> },
        manager,
      );
    });

    this.logger.log({ message: 'Receipt emitted', transferId: command.transferId, receiptId });
  }
}
