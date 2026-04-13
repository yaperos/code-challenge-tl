import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { OutboxRepository } from '../../../common/outbox/outbox.repository';
import { ProcessedEventsRepository } from '../../../common/idempotency/processed-events.repository';
import { buildEventMetadata } from '../../../common/events/base.event';
import { TOPICS } from '../../../kafka/topics.constants';
import { WalletEntity } from '../../domain/entities/wallet.entity';

export interface ReverseDebitCommand {
  commandId: string;
  transferId: string;
  walletId: string;
  amountCents: string;
  currency: string;
  originalEventId: string;
  reason: string;
  country: string;
  correlationId: string;
}

@Injectable()
export class ReverseDebitHandler {
  private readonly logger = new Logger(ReverseDebitHandler.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly outboxRepository: OutboxRepository,
    private readonly processedEventsRepository: ProcessedEventsRepository,
  ) {}

  async handle(command: ReverseDebitCommand): Promise<void> {
    this.logger.log({
      message: 'ReverseDebit command received',
      transferId: command.transferId,
      walletId: command.walletId,
      reason: command.reason,
    });

    const alreadyProcessed = await this.processedEventsRepository.checkAndMark(
      command.commandId,
      'wallet-reverse-handler',
    );
    if (alreadyProcessed) {
      this.logger.warn({ message: 'Duplicate reverse command ignored', commandId: command.commandId });
      return;
    }

    await this.dataSource.transaction(async (manager) => {
      const wallet = await manager.findOne(WalletEntity, {
        where: { id: command.walletId },
      });

      const newBalance = wallet
        ? (BigInt(wallet.balanceCents) + BigInt(command.amountCents)).toString()
        : command.amountCents;

      await manager.query(
        `UPDATE wallets
         SET balance_cents = balance_cents + $1,
             version = version + 1,
             updated_at = NOW()
         WHERE id = $2`,
        [command.amountCents, command.walletId],
      );

      const event = {
        ...buildEventMetadata({
          sagaId: command.transferId,
          country: command.country,
          causationId: command.commandId,
          correlationId: command.correlationId,
          eventType: 'ReverseDebitCompleted',
        }),
        payload: {
          transferId: command.transferId,
          walletId: command.walletId,
          amountCents: command.amountCents,
          newBalanceCents: newBalance,
          reversedEventId: command.originalEventId,
        },
      };

      await this.outboxRepository.save(
        { topic: TOPICS.EVENTS.REVERSE_DEBIT_COMPLETED, key: command.transferId, payload: event as unknown as Record<string, unknown> },
        manager,
      );

      this.logger.log({
        message: 'Debit reversed successfully',
        transferId: command.transferId,
        walletId: command.walletId,
        restoredAmount: command.amountCents,
      });
    });
  }
}
