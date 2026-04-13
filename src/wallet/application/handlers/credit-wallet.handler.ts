import { Injectable, Logger } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { WalletEntity, WalletStatus } from '../../domain/entities/wallet.entity';
import { OutboxRepository } from '../../../common/outbox/outbox.repository';
import { ProcessedEventsRepository } from '../../../common/idempotency/processed-events.repository';
import { buildEventMetadata } from '../../../common/events/base.event';
import { TOPICS } from '../../../kafka/topics.constants';

export interface CreditWalletCommand {
  commandId: string;
  transferId: string;
  walletId: string;
  amountCents: string;
  currency: string;
  country: string;
  correlationId: string;
}

@Injectable()
export class CreditWalletHandler {
  private readonly logger = new Logger(CreditWalletHandler.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly outboxRepository: OutboxRepository,
    private readonly processedEventsRepository: ProcessedEventsRepository,
  ) {}

  async handle(command: CreditWalletCommand): Promise<void> {
    this.logger.log({
      message: 'CreditWallet command received',
      transferId: command.transferId,
      walletId: command.walletId,
    });

    const alreadyProcessed = await this.processedEventsRepository.checkAndMark(
      command.commandId,
      'wallet-credit-handler',
    );
    if (alreadyProcessed) {
      this.logger.warn({ message: 'Duplicate credit command ignored', commandId: command.commandId });
      return;
    }

    await this.dataSource.transaction(async (manager) => {
      const wallet = await manager.findOne(WalletEntity, {
        where: { id: command.walletId },
      });

      if (!wallet) {
        await this.publishCreditFailed(command, 'WALLET_NOT_FOUND', manager);
        return;
      }

      if (wallet.status !== WalletStatus.ACTIVE) {
        await this.publishCreditFailed(command, 'WALLET_BLOCKED', manager);
        return;
      }

      if (wallet.currency.trim() !== command.currency.trim()) {
        await this.publishCreditFailed(command, 'CURRENCY_MISMATCH', manager);
        return;
      }

      const newBalance = (BigInt(wallet.balanceCents) + BigInt(command.amountCents)).toString();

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
          eventType: 'WalletCredited',
        }),
        payload: {
          transferId: command.transferId,
          walletId: command.walletId,
          amountCents: command.amountCents,
          currency: wallet.currency,
          newBalanceCents: newBalance,
        },
      };

      await this.outboxRepository.save(
        { topic: TOPICS.EVENTS.WALLET_CREDITED, key: command.transferId, payload: event as unknown as Record<string, unknown> },
        manager,
      );

      this.logger.log({
        message: 'Wallet credited successfully',
        transferId: command.transferId,
        walletId: command.walletId,
        newBalance,
      });
    });
  }

  private async publishCreditFailed(
    command: CreditWalletCommand,
    reason: string,
    manager: EntityManager,
  ): Promise<void> {
    const event = {
      ...buildEventMetadata({
        sagaId: command.transferId,
        country: command.country,
        causationId: command.commandId,
        correlationId: command.correlationId,
        eventType: 'WalletCreditFailed',
      }),
      payload: {
        transferId: command.transferId,
        walletId: command.walletId,
        reason,
      },
    };
    await this.outboxRepository.save(
      { topic: TOPICS.EVENTS.WALLET_CREDIT_FAILED, key: command.transferId, payload: event as unknown as Record<string, unknown> },
      manager,
    );
  }
}
