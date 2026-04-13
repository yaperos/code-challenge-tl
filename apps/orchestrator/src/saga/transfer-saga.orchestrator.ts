import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ClientKafka } from '@nestjs/microservices';
import { Inject } from '@nestjs/common';
import { firstValueFrom } from 'rxjs';
import { KafkaTopic } from '@contracts/topics';
import {
  DebitWalletCommand,
  CreditWalletCommand,
  SettleFxCommand,
  EmitReceiptCommand,
  ReverseDebitCommand,
} from '@contracts/commands';
import {
  DebitSucceededEvent,
  DebitFailedEvent,
  CreditSucceededEvent,
  CreditFailedEvent,
  FxSettledEvent,
  FxFailedEvent,
  FxAmbiguousEvent,
  ReceiptEmittedEvent,
  TransferUpdatedEvent,
} from '@contracts/events';
import { TransferSagaRepository } from './transfer-saga.repository';
import { TransferSagaEntity } from './transfer-saga.entity';
import { SagaState } from './transfer-saga.states';

@Injectable()
export class TransferSagaOrchestrator implements OnModuleInit {
  private readonly logger = new Logger(TransferSagaOrchestrator.name);

  constructor(
    private readonly sagaRepo: TransferSagaRepository,
    @Inject('KAFKA_CLIENT') private readonly kafka: ClientKafka,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.kafka.connect();
  }

  async start(saga: TransferSagaEntity): Promise<void> {
    await this.sagaRepo.save(saga);
    this.logger.log(`Saga ${saga.id} started`);
    await this.publishUpdate(saga);
    await this.emitDebit(saga);
  }

  // ─── Step handlers ────────────────────────────────────────────────────────

  async onDebitSucceeded(event: DebitSucceededEvent): Promise<void> {
    const saga = await this.loadSaga(event.sagaId);
    if (!saga) return;

    const transitioned = await this.sagaRepo.transitionState(
      saga.id, SagaState.PENDING, SagaState.DEBITED, saga.version,
    );
    if (!transitioned) return;

    await this.publishUpdate({ ...saga, state: SagaState.DEBITED });
    await this.emitCredit(saga);
  }

  async onDebitFailed(event: DebitFailedEvent): Promise<void> {
    const saga = await this.loadSaga(event.sagaId);
    if (!saga) return;

    const transitioned = await this.sagaRepo.transitionState(
      saga.id, SagaState.PENDING, SagaState.FAILED, saga.version,
      { failureReason: event.reason },
    );
    if (!transitioned) return;

    await this.publishUpdate({ ...saga, state: SagaState.FAILED, failureReason: event.reason });
  }

  async onCreditSucceeded(event: CreditSucceededEvent): Promise<void> {
    const saga = await this.loadSaga(event.sagaId);
    if (!saga) return;

    const transitioned = await this.sagaRepo.transitionState(
      saga.id, SagaState.DEBITED, SagaState.CREDITED, saga.version,
    );
    if (!transitioned) return;

    await this.publishUpdate({ ...saga, state: SagaState.CREDITED });
    await this.emitFx(saga);
  }

  async onCreditFailed(event: CreditFailedEvent): Promise<void> {
    const saga = await this.loadSaga(event.sagaId);
    if (!saga) return;

    const transitioned = await this.sagaRepo.transitionState(
      saga.id, SagaState.DEBITED, SagaState.COMPENSATING, saga.version,
      { failureReason: event.reason },
    );
    if (!transitioned) return;

    await this.publishUpdate({ ...saga, state: SagaState.COMPENSATING, failureReason: event.reason });
    await this.emitReverseDebit(saga, event.reason);
  }

  async onFxSettled(event: FxSettledEvent): Promise<void> {
    const saga = await this.loadSaga(event.sagaId);
    if (!saga) return;

    const transitioned = await this.sagaRepo.transitionState(
      saga.id, SagaState.CREDITED, SagaState.FX_SETTLED, saga.version,
      { fxRate: event.rate },
    );
    if (!transitioned) return;

    await this.publishUpdate({ ...saga, state: SagaState.FX_SETTLED, fxRate: event.rate });
    await this.emitReceipt(saga, event.rate);
  }

  async onFxFailed(event: FxFailedEvent): Promise<void> {
    const saga = await this.loadSaga(event.sagaId);
    if (!saga) return;

    const transitioned = await this.sagaRepo.transitionState(
      saga.id, SagaState.CREDITED, SagaState.COMPENSATING, saga.version,
      { failureReason: event.reason },
    );
    if (!transitioned) return;

    await this.publishUpdate({ ...saga, state: SagaState.COMPENSATING, failureReason: event.reason });
    await this.emitReverseDebit(saga, event.reason);
  }

  async onFxAmbiguous(event: FxAmbiguousEvent): Promise<void> {
    const saga = await this.loadSaga(event.sagaId);
    if (!saga) return;

    // No se compensa — el estado real del FX es desconocido.
    // Un job de reconciliación externo debe resolverlo antes de reintentar o revertir.
    const failureReason = `FX timeout after ${event.timeoutMs}ms`;
    await this.sagaRepo.transitionState(
      saga.id, SagaState.CREDITED, SagaState.AMBIGUOUS, saga.version,
      { failureReason },
    );
    await this.publishUpdate({ ...saga, state: SagaState.AMBIGUOUS, failureReason });
    this.logger.error(`Saga ${saga.id} AMBIGUOUS — manual reconciliation required`);
  }

  async onReceiptEmitted(event: ReceiptEmittedEvent): Promise<void> {
    const saga = await this.loadSaga(event.sagaId);
    if (!saga) return;

    await this.sagaRepo.transitionState(
      saga.id, SagaState.FX_SETTLED, SagaState.COMPLETED, saga.version,
    );
    await this.publishUpdate({ ...saga, state: SagaState.COMPLETED }, event.receiptId);
    this.logger.log(`Saga ${saga.id} COMPLETED`);
  }

  // ─── Kafka emissions ──────────────────────────────────────────────────────

  private async emitDebit(saga: TransferSagaEntity): Promise<void> {
    const cmd: DebitWalletCommand = {
      sagaId: saga.id,
      walletId: saga.debitWalletId,
      amount: saga.amount,
      currency: saga.currency,
    };
    await firstValueFrom(this.kafka.emit(KafkaTopic.DEBIT_WALLET, cmd));
  }

  private async emitCredit(saga: TransferSagaEntity): Promise<void> {
    const cmd: CreditWalletCommand = {
      sagaId: saga.id,
      walletId: saga.creditWalletId,
      amount: saga.amount,
      currency: saga.currency,
    };
    await firstValueFrom(this.kafka.emit(KafkaTopic.CREDIT_WALLET, cmd));
  }

  private async emitFx(saga: TransferSagaEntity): Promise<void> {
    const cmd: SettleFxCommand = {
      sagaId: saga.id,
      fromCurrency: saga.currency,
      toCurrency: saga.currency,
      amount: saga.amount,
    };
    await firstValueFrom(this.kafka.emit(KafkaTopic.SETTLE_FX, cmd));
  }

  private async emitReceipt(saga: TransferSagaEntity, fxRate: number): Promise<void> {
    const cmd: EmitReceiptCommand = {
      sagaId: saga.id,
      debitWalletId: saga.debitWalletId,
      creditWalletId: saga.creditWalletId,
      amount: saga.amount,
      currency: saga.currency,
      fxRate,
    };
    await firstValueFrom(this.kafka.emit(KafkaTopic.EMIT_RECEIPT, cmd));
  }

  private async emitReverseDebit(saga: TransferSagaEntity, reason: string): Promise<void> {
    const cmd: ReverseDebitCommand = {
      sagaId: saga.id,
      walletId: saga.debitWalletId,
      amount: saga.amount,
      currency: saga.currency,
      reason,
    };
    await firstValueFrom(this.kafka.emit(KafkaTopic.REVERSE_DEBIT, cmd));
  }

  private async publishUpdate(
    saga: Pick<TransferSagaEntity, 'id' | 'state' | 'debitWalletId' | 'creditWalletId' | 'amount' | 'currency' | 'fxRate' | 'failureReason'>,
    receiptId: string | null = null,
  ): Promise<void> {
    const event: TransferUpdatedEvent = {
      sagaId: saga.id,
      state: saga.state,
      debitWalletId: saga.debitWalletId,
      creditWalletId: saga.creditWalletId,
      amount: saga.amount,
      currency: saga.currency,
      fxRate: saga.fxRate,
      receiptId,
      failureReason: saga.failureReason,
    };
    await firstValueFrom(this.kafka.emit(KafkaTopic.TRANSFER_UPDATED, event));
  }

  // ─── Internal ─────────────────────────────────────────────────────────────

  private async loadSaga(sagaId: string): Promise<TransferSagaEntity | null> {
    const saga = await this.sagaRepo.findById(sagaId);
    if (!saga) {
      this.logger.warn(`Saga ${sagaId} not found — possible out-of-order event`);
    }
    return saga;
  }
}
