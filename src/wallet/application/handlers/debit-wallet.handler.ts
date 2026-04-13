import { Injectable, Logger } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { WalletEntity, WalletStatus } from '../../domain/entities/wallet.entity';
import { OutboxRepository } from '../../../common/outbox/outbox.repository';
import { ProcessedEventsRepository } from '../../../common/idempotency/processed-events.repository';
import { buildEventMetadata } from '../../../common/events/base.event';
import { TOPICS } from '../../../kafka/topics.constants';

const MAX_OPTIMISTIC_RETRIES = 3;
const RETRY_DELAY_MS = 50;

export interface DebitWalletCommand {
  commandId: string;
  transferId: string;
  walletId: string;
  amountCents: string;
  currency: string;
  country: string;
  correlationId: string;
}

@Injectable()
export class DebitWalletHandler {
  private readonly logger = new Logger(DebitWalletHandler.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly outboxRepository: OutboxRepository,
    private readonly processedEventsRepository: ProcessedEventsRepository,
  ) {}

  async handle(command: DebitWalletCommand): Promise<void> {
    this.logger.log({
      message: 'DebitWallet command received',
      transferId: command.transferId,
      walletId: command.walletId,
      correlationId: command.correlationId,
    });

    // Idempotencia: ignorar si ya procesamos este comando
    const alreadyProcessed = await this.processedEventsRepository.checkAndMark(
      command.commandId,
      'wallet-debit-handler',
    );
    if (alreadyProcessed) {
      this.logger.warn({ message: 'Duplicate command ignored', commandId: command.commandId });
      return;
    }

    for (let attempt = 1; attempt <= MAX_OPTIMISTIC_RETRIES; attempt++) {
      const result = await this.attemptDebit(command);
      if (result.done) return;
      if (result.nonRetryable) return;

      this.logger.warn({
        message: `Optimistic lock conflict on wallet, retry ${attempt}/${MAX_OPTIMISTIC_RETRIES}`,
        walletId: command.walletId,
        transferId: command.transferId,
      });
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS * attempt));
    }

    // Agotados los reintentos: fallo por concurrencia
    await this.dataSource.transaction(async (manager) => {
      const event = {
        ...buildEventMetadata({
          sagaId: command.transferId,
          country: command.country,
          causationId: command.commandId,
          correlationId: command.correlationId,
          eventType: 'WalletDebitFailed',
        }),
        payload: {
          transferId: command.transferId,
          walletId: command.walletId,
          reason: 'CONCURRENCY_CONFLICT',
          attemptedAmountCents: command.amountCents,
          currentBalanceCents: '0',
        },
      };
      await this.outboxRepository.save(
        { topic: TOPICS.EVENTS.WALLET_DEBIT_FAILED, key: command.transferId, payload: event as unknown as Record<string, unknown> },
        manager,
      );
    });
  }

  private async attemptDebit(
    command: DebitWalletCommand,
  ): Promise<{ done: boolean; nonRetryable: boolean }> {
    return this.dataSource.transaction(async (manager) => {
      const wallet = await manager.findOne(WalletEntity, {
        where: { id: command.walletId },
      });

      if (!wallet) {
        await this.publishDebitFailed(command, 'WALLET_NOT_FOUND', '0', manager);
        return { done: true, nonRetryable: true };
      }

      if (wallet.status !== WalletStatus.ACTIVE) {
        await this.publishDebitFailed(command, 'WALLET_BLOCKED', wallet.balanceCents, manager);
        return { done: true, nonRetryable: true };
      }

      const amountCents = BigInt(command.amountCents);
      if (!wallet.canDebit(amountCents)) {
        await this.publishDebitFailed(command, 'INSUFFICIENT_FUNDS', wallet.balanceCents, manager);
        return { done: true, nonRetryable: true };
      }

      // Optimistic locking sin SELECT FOR UPDATE:
      // Incluimos version = $3 en el WHERE para detectar escrituras concurrentes.
      // Si otra transacción modificó la wallet entre nuestro SELECT y este UPDATE,
      // la versión no coincidirá y el UPDATE afectará 0 filas.
      //
      // WHY RETURNING id en vez de rowCount:
      // TypeORM con driver pg retorna el resultado de RETURNING como array de objetos.
      // result.rowCount no es confiable en este contexto — siempre verificar
      // si el array tiene elementos para confirmar que el UPDATE tuvo efecto.
      //
      // WHY balance_cents >= $1 también en el WHERE (no solo en canDebit arriba):
      // El check de canDebit() opera sobre datos leídos antes de la transacción.
      // Este WHERE actúa como segunda línea de defensa ante race conditions:
      // garantiza que el balance no cayó por debajo del mínimo entre el SELECT y el UPDATE.
      const updated = await manager.query<Array<{ id: string }>>(
        `UPDATE wallets
         SET balance_cents = balance_cents - $1,
             version = version + 1,
             updated_at = NOW()
         WHERE id = $2
           AND version = $3
           AND balance_cents >= $1
           AND status = 'ACTIVE'
         RETURNING id`,
        [command.amountCents, command.walletId, wallet.version],
      );

      if (!updated || updated.length === 0) {
        // Version mismatch → retry
        return { done: false, nonRetryable: false };
      }

      const newBalance = (BigInt(wallet.balanceCents) - amountCents).toString();
      const event = {
        ...buildEventMetadata({
          sagaId: command.transferId,
          country: command.country,
          causationId: command.commandId,
          correlationId: command.correlationId,
          eventType: 'WalletDebited',
        }),
        payload: {
          transferId: command.transferId,
          walletId: command.walletId,
          amountCents: command.amountCents,
          currency: wallet.currency,
          newBalanceCents: newBalance,
          walletVersion: wallet.version + 1,
        },
      };

      await this.outboxRepository.save(
        { topic: TOPICS.EVENTS.WALLET_DEBITED, key: command.transferId, payload: event as unknown as Record<string, unknown> },
        manager,
      );

      this.logger.log({
        message: 'Wallet debited successfully',
        transferId: command.transferId,
        walletId: command.walletId,
        newBalance,
      });

      return { done: true, nonRetryable: false };
    });
  }

  private async publishDebitFailed(
    command: DebitWalletCommand,
    reason: string,
    currentBalanceCents: string,
    manager: EntityManager,
  ): Promise<void> {
    const event = {
      ...buildEventMetadata({
        sagaId: command.transferId,
        country: command.country,
        causationId: command.commandId,
        correlationId: command.correlationId,
        eventType: 'WalletDebitFailed',
      }),
      payload: {
        transferId: command.transferId,
        walletId: command.walletId,
        reason,
        attemptedAmountCents: command.amountCents,
        currentBalanceCents,
      },
    };
    await this.outboxRepository.save(
      { topic: TOPICS.EVENTS.WALLET_DEBIT_FAILED, key: command.transferId, payload: event as unknown as Record<string, unknown> },
      manager,
    );
  }
}
