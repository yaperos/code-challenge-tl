import { Injectable, Logger } from '@nestjs/common';
import { TransferReadModelRepository } from '../infrastructure/persistence/transfer-read-model.repository';
import { RedisReadModelCache } from '../infrastructure/cache/redis-read-model.cache';
import { TransferReadModel } from '../domain/transfer-read-model.interface';

@Injectable()
export class TransferStateProjector {
  private readonly logger = new Logger(TransferStateProjector.name);

  constructor(
    private readonly repository: TransferReadModelRepository,
    private readonly cache: RedisReadModelCache,
  ) {}

  async project(event: Record<string, unknown>): Promise<void> {
    const eventType = event['eventType'] as string;
    const sagaId = event['sagaId'] as string;
    const payload = (event['payload'] ?? {}) as Record<string, unknown>;

    this.logger.debug({ message: 'Projecting event', eventType, sagaId });

    switch (eventType) {
      case 'TransferRequested':
        await this.onTransferRequested(event, payload);
        break;
      case 'WalletDebited':
        await this.updateStep(sagaId, 'DEBIT_PENDING', 'DEBIT_WALLET', event);
        break;
      case 'WalletDebitFailed':
        await this.updateFailed(sagaId, 'DEBIT_WALLET', event, String(payload['reason']));
        break;
      case 'WalletCredited':
        await this.updateStep(sagaId, 'CREDIT_PENDING', 'CREDIT_WALLET', event);
        break;
      case 'WalletCreditFailed':
        await this.updateStep(sagaId, 'REVERSING', 'REVERSE_DEBIT', event, true);
        break;
      case 'ReverseDebitCompleted':
        await this.updateStep(sagaId, 'REVERSED', 'REVERSE_DEBIT', event, undefined, undefined, 'COMPLETED');
        break;
      case 'FXSettled':
        await this.onFXSettled(sagaId, event, payload);
        break;
      case 'FXSettlementFailed':
        await this.updateStep(sagaId, (payload['isAmbiguous'] as boolean) ? 'FX_AMBIGUOUS' : 'REVERSING', 'SETTLE_FX', event);
        break;
      case 'ReceiptEmitted':
        await this.updateStep(sagaId, 'RECEIPT_PENDING', 'EMIT_RECEIPT', event, false, String(payload['receiptId']));
        break;
      case 'TransferCompleted':
        await this.onTransferCompleted(sagaId, event, payload);
        break;
      case 'TransferFailed':
        await this.onTransferFailed(sagaId, event, payload);
        break;
      default:
        this.logger.debug({ message: 'No projection for event type', eventType });
    }
  }

  private async onTransferRequested(
    event: Record<string, unknown>,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const model: Partial<TransferReadModel> & { transferId: string } = {
      transferId: event['sagaId'] as string,
      status: 'PENDING',
      sourceWalletId: payload['sourceWalletId'] as string,
      destinationWalletId: payload['destinationWalletId'] as string,
      amountCents: payload['amountCents'] as string,
      sourceCurrency: payload['sourceCurrency'] as string,
      destinationCurrency: payload['destinationCurrency'] as string,
      sourceCountry: payload['sourceCountry'] as string,
      destinationCountry: payload['destinationCountry'] as string,
      currentStep: 'CREATE',
      stepHistory: [],
      sagaEvents: [{ eventId: event['eventId'] as string, eventType: 'TransferRequested', occurredAt: event['occurredAt'] as string }],
      compensated: false,
      createdAt: event['occurredAt'] as string,
    };
    await this.repository.upsert(model);
    await this.cache.set(model as TransferReadModel);
  }

  private isDuplicate(sagaEvents: Array<{ eventId: string }>, eventId: string): boolean {
    return sagaEvents.some((e) => e.eventId === eventId);
  }

  private async updateStep(
    sagaId: string,
    status: string,
    step: string,
    event: Record<string, unknown>,
    compensated?: boolean,
    receiptId?: string,
    stepStatus: 'STARTED' | 'COMPLETED' = 'STARTED',
  ): Promise<void> {
    const existing = await this.repository.findById(sagaId);
    const eventId = event['eventId'] as string;
    const existingSagaEvents = existing?.sagaEvents ?? [];

    // Idempotencia: no agregar si ya procesamos este eventId
    if (this.isDuplicate(existingSagaEvents, eventId)) {
      this.logger.debug({ message: 'Duplicate event ignored in projector', eventId });
      return;
    }

    const stepHistory = [
      ...(existing?.stepHistory ?? []),
      { step, status: stepStatus, occurredAt: event['occurredAt'] as string, eventId },
    ];
    const sagaEvents = [
      ...existingSagaEvents,
      { eventId, eventType: event['eventType'] as string, occurredAt: event['occurredAt'] as string },
    ];

    const update: Partial<TransferReadModel> & { transferId: string } = {
      ...(existing ?? {}),
      transferId: sagaId,
      status,
      currentStep: step,
      stepHistory,
      sagaEvents,
      compensated: compensated ?? existing?.compensated ?? false,
      receiptId: receiptId ?? existing?.receiptId ?? null,
    };

    await this.repository.upsert(update);
    if (existing) {
      await this.cache.set({ ...existing, ...update } as TransferReadModel);
    }
  }

  private async onFXSettled(
    sagaId: string,
    event: Record<string, unknown>,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const existing = await this.repository.findById(sagaId);
    const update: Partial<TransferReadModel> & { transferId: string } = {
      ...(existing ?? {}),
      transferId: sagaId,
      status: 'FX_PENDING',
      currentStep: 'SETTLE_FX',
      exchangeRate: payload['exchangeRate'] as string,
      stepHistory: [...(existing?.stepHistory ?? []), { step: 'SETTLE_FX', status: 'COMPLETED', occurredAt: event['occurredAt'] as string, eventId: event['eventId'] as string }],
      sagaEvents: [...(existing?.sagaEvents ?? []), { eventId: event['eventId'] as string, eventType: 'FXSettled', occurredAt: event['occurredAt'] as string }],
    };
    await this.repository.upsert(update);
    if (existing) await this.cache.set({ ...existing, ...update } as TransferReadModel);
  }

  private async onTransferCompleted(
    sagaId: string,
    event: Record<string, unknown>,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const existing = await this.repository.findById(sagaId);
    const eventId = event['eventId'] as string;
    const existingSagaEvents = existing?.sagaEvents ?? [];

    if (this.isDuplicate(existingSagaEvents, eventId)) {
      this.logger.debug({ message: 'Duplicate TransferCompleted event ignored', eventId });
      return;
    }

    const now = event['occurredAt'] as string ?? new Date().toISOString();
    const update: Partial<TransferReadModel> & { transferId: string } = {
      ...(existing ?? {}),
      transferId: sagaId,
      status: 'COMPLETED',
      currentStep: 'COMPLETED',
      completedAt: now,
      stepHistory: [...(existing?.stepHistory ?? []), { step: 'COMPLETED', status: 'COMPLETED', occurredAt: now, eventId }],
      sagaEvents: [...existingSagaEvents, { eventId, eventType: 'TransferCompleted', occurredAt: now }],
      receiptId: (payload['receiptId'] as string | null) ?? existing?.receiptId ?? null,
    };
    await this.repository.upsert(update);
    if (existing) await this.cache.set({ ...existing, ...update } as TransferReadModel);
    this.logger.log({ message: 'Read model updated: COMPLETED', transferId: sagaId });
  }

  private async updateFailed(
    sagaId: string,
    step: string,
    event: Record<string, unknown>,
    reason: string,
  ): Promise<void> {
    const existing = await this.repository.findById(sagaId);
    const eventId = event['eventId'] as string;
    const existingSagaEvents = existing?.sagaEvents ?? [];

    if (this.isDuplicate(existingSagaEvents, eventId)) {
      this.logger.debug({ message: 'Duplicate failed event ignored', eventId });
      return;
    }

    const now = event['occurredAt'] as string ?? new Date().toISOString();
    const update: Partial<TransferReadModel> & { transferId: string } = {
      ...(existing ?? {}),
      transferId: sagaId,
      status: 'FAILED',
      currentStep: 'FAILED',
      failureReason: reason,
      completedAt: now,
      stepHistory: [...(existing?.stepHistory ?? []), { step, status: 'FAILED', occurredAt: now, eventId }],
      sagaEvents: [...existingSagaEvents, { eventId, eventType: event['eventType'] as string, occurredAt: now }],
    };
    await this.repository.upsert(update);
    if (existing) await this.cache.set({ ...existing, ...update } as TransferReadModel);
  }

  private async onTransferFailed(
    sagaId: string,
    event: Record<string, unknown>,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const existing = await this.repository.findById(sagaId);
    const eventId = event['eventId'] as string;
    const existingSagaEvents = existing?.sagaEvents ?? [];

    // Idempotencia: no agregar si ya procesamos este eventId
    if (this.isDuplicate(existingSagaEvents, eventId)) {
      this.logger.debug({ message: 'Duplicate TransferFailed event ignored', eventId });
      return;
    }

    const now = event['occurredAt'] as string ?? new Date().toISOString();
    const update: Partial<TransferReadModel> & { transferId: string } = {
      ...(existing ?? {}),
      transferId: sagaId,
      status: 'FAILED',
      currentStep: 'FAILED',
      failureReason: String(payload['reason']),
      compensated: Boolean(payload['compensated']),
      completedAt: now,
      stepHistory: [...(existing?.stepHistory ?? []), { step: 'FAILED', status: 'FAILED', occurredAt: now, eventId }],
      sagaEvents: [...existingSagaEvents, { eventId, eventType: 'TransferFailed', occurredAt: now }],
    };
    await this.repository.upsert(update);
    if (existing) await this.cache.set({ ...existing, ...update } as TransferReadModel);
  }
}
