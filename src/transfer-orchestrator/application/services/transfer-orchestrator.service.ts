import { Injectable, Logger, ConflictException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { SagaInstanceEntity } from '../../domain/entities/saga-instance.entity';
import { TransferEntity } from '../../domain/entities/transfer.entity';
import { TransferStatus, SagaStep } from '../../domain/enums/transfer-status.enum';
import { SagaStateMachine } from '../../domain/state-machine/saga-state-machine';
import { OutboxRepository } from '../../../common/outbox/outbox.repository';
import { ProcessedEventsRepository } from '../../../common/idempotency/processed-events.repository';
import { buildEventMetadata } from '../../../common/events/base.event';
import { TOPICS } from '../../../kafka/topics.constants';

export interface InitiateTransferDto {
  sourceWalletId: string;
  destinationWalletId: string;
  amountCents: string;
  sourceCurrency: string;
  destinationCurrency: string;
  sourceCountry: string;
  destinationCountry: string;
  idempotencyKey: string;
  requestedBy: string;
  correlationId: string;
}

@Injectable()
export class TransferOrchestratorService {
  private readonly logger = new Logger(TransferOrchestratorService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly outboxRepository: OutboxRepository,
    private readonly processedEventsRepository: ProcessedEventsRepository,
  ) {}

  // ============================================================
  // INITIATE TRANSFER (Síncrono - HTTP entry point)
  // ============================================================
  async initiateTransfer(dto: InitiateTransferDto): Promise<{ transferId: string; status: string }> {
    // Idempotencia por cliente
    const existing = await this.dataSource
      .getRepository(TransferEntity)
      .findOne({ where: { idempotencyKey: dto.idempotencyKey } });

    if (existing) {
      this.logger.log({ message: 'Idempotent request, returning existing transfer', transferId: existing.id });
      return { transferId: existing.id, status: existing.status };
    }

    const transferId = uuidv4();

    await this.dataSource.transaction(async (manager) => {
      const transfer = manager.create(TransferEntity, {
        id: transferId,
        sourceWalletId: dto.sourceWalletId,
        destinationWalletId: dto.destinationWalletId,
        amountCents: dto.amountCents,
        sourceCurrency: dto.sourceCurrency,
        destinationCurrency: dto.destinationCurrency,
        sourceCountry: dto.sourceCountry,
        destinationCountry: dto.destinationCountry,
        status: TransferStatus.PENDING,
        idempotencyKey: dto.idempotencyKey,
        correlationId: dto.correlationId,
        requestedBy: dto.requestedBy,
        exchangeRate: null,
        completedAt: null,
      });
      await manager.save(transfer);

      const saga = manager.create(SagaInstanceEntity, {
        id: transferId,
        status: TransferStatus.PENDING,
        currentStep: SagaStep.CREATE,
        country: dto.sourceCountry,
        correlationId: dto.correlationId,
        compensationContext: null,
        stepHistory: [],
        retryCount: 0,
      });
      await manager.save(saga);

      const event = {
        ...buildEventMetadata({
          sagaId: transferId,
          country: dto.sourceCountry,
          causationId: transferId,
          correlationId: dto.correlationId,
          eventType: 'TransferRequested',
        }),
        payload: {
          transferId,
          sourceWalletId: dto.sourceWalletId,
          destinationWalletId: dto.destinationWalletId,
          amountCents: dto.amountCents,
          sourceCurrency: dto.sourceCurrency,
          destinationCurrency: dto.destinationCurrency,
          sourceCountry: dto.sourceCountry,
          destinationCountry: dto.destinationCountry,
        },
      };

      await this.outboxRepository.save(
        { topic: TOPICS.EVENTS.TRANSFER_REQUESTED, key: transferId, payload: event as unknown as Record<string, unknown> },
        manager,
      );
    });

    this.logger.log({ message: 'Transfer initiated', transferId, correlationId: dto.correlationId });
    return { transferId, status: TransferStatus.PENDING };
  }

  // ============================================================
  // EVENT HANDLERS (Asíncronos - consumidos desde Kafka)
  // ============================================================

  async onTransferRequested(event: Record<string, unknown>): Promise<void> {
    const sagaId = event['sagaId'] as string;
    const payload = event['payload'] as Record<string, unknown>;

    await this.transitionSaga({
      sagaId,
      triggeringEventId: event['eventId'] as string,
      expectedStatus: TransferStatus.PENDING,
      nextStatus: TransferStatus.DEBIT_PENDING,
      nextStep: SagaStep.DEBIT_WALLET,
      correlationId: event['correlationId'] as string,
      action: async (manager, saga) => {
        const transfer = await manager.findOneOrFail(TransferEntity, { where: { id: saga.id } });
        const command = {
          commandId: uuidv4(),
          transferId: saga.id,
          walletId: transfer.sourceWalletId,
          amountCents: transfer.amountCents,
          currency: transfer.sourceCurrency,
          country: transfer.sourceCountry,
          correlationId: saga.correlationId,
        };
        await this.outboxRepository.save(
          { topic: TOPICS.COMMANDS.DEBIT_WALLET, key: saga.id, payload: command as unknown as Record<string, unknown> },
          manager,
        );
      },
    });
  }

  async onWalletDebited(event: Record<string, unknown>): Promise<void> {
    const sagaId = event['sagaId'] as string;
    const payload = event['payload'] as Record<string, unknown>;

    await this.transitionSaga({
      sagaId,
      triggeringEventId: event['eventId'] as string,
      expectedStatus: TransferStatus.DEBIT_PENDING,
      nextStatus: TransferStatus.CREDIT_PENDING,
      nextStep: SagaStep.CREDIT_WALLET,
      correlationId: event['correlationId'] as string,
      action: async (manager, saga) => {
        // Guardar contexto para compensación
        saga.compensationContext = {
          debitEventId: event['eventId'] as string,
          walletSourceId: payload['walletId'] as string,
          amountCents: payload['amountCents'] as string,
          currency: payload['currency'] as string,
        };
        await manager.save(saga);

        const transfer = await manager.findOneOrFail(TransferEntity, { where: { id: saga.id } });
        const command = {
          commandId: uuidv4(),
          transferId: saga.id,
          walletId: transfer.destinationWalletId,
          amountCents: payload['amountCents'] as string,
          currency: transfer.destinationCurrency,
          country: transfer.destinationCountry,
          correlationId: saga.correlationId,
        };
        await this.outboxRepository.save(
          { topic: TOPICS.COMMANDS.CREDIT_WALLET, key: saga.id, payload: command as unknown as Record<string, unknown> },
          manager,
        );
      },
    });
  }

  async onWalletDebitFailed(event: Record<string, unknown>): Promise<void> {
    const sagaId = event['sagaId'] as string;
    const payload = event['payload'] as Record<string, unknown>;

    await this.transitionSaga({
      sagaId,
      triggeringEventId: event['eventId'] as string,
      expectedStatus: TransferStatus.DEBIT_PENDING,
      nextStatus: TransferStatus.FAILED,
      nextStep: SagaStep.DEBIT_WALLET,
      correlationId: event['correlationId'] as string,
      action: async (manager, saga) => {
        await this.markTransferFailed(manager, saga.id, `DebitFailed: ${String(payload['reason'])}`);
        await this.emitTransferFailed(manager, saga, 'DEBIT', String(payload['reason']), false, null);
      },
    });
  }

  async onWalletCredited(event: Record<string, unknown>): Promise<void> {
    const sagaId = event['sagaId'] as string;

    await this.transitionSaga({
      sagaId,
      triggeringEventId: event['eventId'] as string,
      expectedStatus: TransferStatus.CREDIT_PENDING,
      nextStatus: TransferStatus.FX_PENDING,
      nextStep: SagaStep.SETTLE_FX,
      correlationId: event['correlationId'] as string,
      action: async (manager, saga) => {
        const transfer = await manager.findOneOrFail(TransferEntity, { where: { id: saga.id } });
        const command = {
          commandId: uuidv4(),
          transferId: saga.id,
          sourceCurrency: transfer.sourceCurrency,
          destinationCurrency: transfer.destinationCurrency,
          amountCents: transfer.amountCents,
          country: saga.country,
          correlationId: saga.correlationId,
        };
        await this.outboxRepository.save(
          { topic: TOPICS.COMMANDS.SETTLE_FX, key: saga.id, payload: command as unknown as Record<string, unknown> },
          manager,
        );
      },
    });
  }

  async onWalletCreditFailed(event: Record<string, unknown>): Promise<void> {
    const sagaId = event['sagaId'] as string;
    const payload = event['payload'] as Record<string, unknown>;

    this.logger.warn({
      message: 'CreditWallet failed — initiating MANDATORY compensation',
      transferId: sagaId,
      reason: payload['reason'],
    });

    await this.transitionSaga({
      sagaId,
      triggeringEventId: event['eventId'] as string,
      expectedStatus: TransferStatus.CREDIT_PENDING,
      nextStatus: TransferStatus.REVERSING,
      nextStep: SagaStep.REVERSE_DEBIT,
      correlationId: event['correlationId'] as string,
      action: async (manager, saga) => {
        const ctx = saga.compensationContext;
        if (!ctx?.walletSourceId || !ctx.amountCents || !ctx.debitEventId) {
          throw new Error(`CRITICAL: Missing compensation context for saga ${saga.id}`);
        }

        const command = {
          commandId: uuidv4(),
          transferId: saga.id,
          walletId: ctx.walletSourceId,
          amountCents: ctx.amountCents,
          currency: ctx.currency ?? 'PEN',
          originalEventId: ctx.debitEventId,
          reason: `CreditFailed: ${String(payload['reason'])}`,
          country: saga.country,
          correlationId: saga.correlationId,
        };
        await this.outboxRepository.save(
          { topic: TOPICS.COMMANDS.REVERSE_DEBIT, key: saga.id, payload: command as unknown as Record<string, unknown> },
          manager,
        );
      },
    });
  }

  async onReverseDebitCompleted(event: Record<string, unknown>): Promise<void> {
    const sagaId = event['sagaId'] as string;

    await this.transitionSaga({
      sagaId,
      triggeringEventId: event['eventId'] as string,
      expectedStatus: TransferStatus.REVERSING,
      nextStatus: TransferStatus.REVERSED,
      nextStep: SagaStep.REVERSE_DEBIT,
      correlationId: event['correlationId'] as string,
      action: async (manager, saga) => {
        // REVERSED → FAILED en la misma acción
        saga.status = TransferStatus.FAILED;
        await manager.save(saga);
        await this.markTransferFailed(manager, saga.id, 'CreditFailed — debit reversed');
        await this.emitTransferFailed(manager, saga, 'CREDIT', 'CreditFailed', true, event['eventId'] as string);
      },
    });
  }

  async onFXSettled(event: Record<string, unknown>): Promise<void> {
    const sagaId = event['sagaId'] as string;
    const payload = event['payload'] as Record<string, unknown>;

    // FX puede resolverse desde FX_PENDING o FX_AMBIGUOUS
    const saga = await this.dataSource.getRepository(SagaInstanceEntity).findOne({ where: { id: sagaId } });
    if (!saga) return;

    const expectedStatus =
      saga.status === TransferStatus.FX_AMBIGUOUS
        ? TransferStatus.FX_AMBIGUOUS
        : TransferStatus.FX_PENDING;

    await this.transitionSaga({
      sagaId,
      triggeringEventId: event['eventId'] as string,
      expectedStatus,
      nextStatus: TransferStatus.RECEIPT_PENDING,
      nextStep: SagaStep.EMIT_RECEIPT,
      correlationId: event['correlationId'] as string,
      action: async (manager, saga) => {
        await manager.update(TransferEntity, { id: saga.id }, {
          exchangeRate: payload['exchangeRate'] as string,
        });

        const command = {
          commandId: uuidv4(),
          transferId: saga.id,
          country: saga.country,
          correlationId: saga.correlationId,
        };
        await this.outboxRepository.save(
          { topic: TOPICS.COMMANDS.EMIT_RECEIPT, key: saga.id, payload: command as unknown as Record<string, unknown> },
          manager,
        );
      },
    });
  }

  async onFXSettlementFailed(event: Record<string, unknown>): Promise<void> {
    const sagaId = event['sagaId'] as string;
    const payload = event['payload'] as Record<string, unknown>;
    const isAmbiguous = payload['isAmbiguous'] as boolean;

    if (isAmbiguous) {
      this.logger.warn({
        message: 'FX settlement ambiguous — transitioning to FX_AMBIGUOUS',
        transferId: sagaId,
      });
      await this.transitionSaga({
        sagaId,
        triggeringEventId: event['eventId'] as string,
        expectedStatus: TransferStatus.FX_PENDING,
        nextStatus: TransferStatus.FX_AMBIGUOUS,
        nextStep: SagaStep.SETTLE_FX,
        correlationId: event['correlationId'] as string,
        action: async (_manager, _saga) => {
          // La resolución vendrá de FXService via reintentos periódicos
        },
      });
    } else {
      // FX definitivamente falló: compensar
      await this.transitionSaga({
        sagaId,
        triggeringEventId: event['eventId'] as string,
        expectedStatus: TransferStatus.FX_PENDING,
        nextStatus: TransferStatus.REVERSING,
        nextStep: SagaStep.REVERSE_DEBIT,
        correlationId: event['correlationId'] as string,
        action: async (manager, saga) => {
          const ctx = saga.compensationContext;
          if (!ctx?.walletSourceId || !ctx.amountCents || !ctx.debitEventId) return;

          const command = {
            commandId: uuidv4(),
            transferId: saga.id,
            walletId: ctx.walletSourceId,
            amountCents: ctx.amountCents,
            currency: ctx.currency ?? 'PEN',
            originalEventId: ctx.debitEventId,
            reason: 'FXSettlementFailed',
            country: saga.country,
            correlationId: saga.correlationId,
          };
          await this.outboxRepository.save(
            { topic: TOPICS.COMMANDS.REVERSE_DEBIT, key: saga.id, payload: command as unknown as Record<string, unknown> },
            manager,
          );
        },
      });
    }
  }

  async onReceiptEmitted(event: Record<string, unknown>): Promise<void> {
    const sagaId = event['sagaId'] as string;
    const payload = event['payload'] as Record<string, unknown>;

    await this.transitionSaga({
      sagaId,
      triggeringEventId: event['eventId'] as string,
      expectedStatus: TransferStatus.RECEIPT_PENDING,
      nextStatus: TransferStatus.COMPLETED,
      nextStep: SagaStep.EMIT_RECEIPT,
      correlationId: event['correlationId'] as string,
      action: async (manager, saga) => {
        const now = new Date();
        await manager.update(TransferEntity, { id: saga.id }, {
          status: TransferStatus.COMPLETED,
          completedAt: now,
        });

        const transfer = await manager.findOneOrFail(TransferEntity, { where: { id: saga.id } });
        const completedEvent = {
          ...buildEventMetadata({
            sagaId: saga.id,
            country: saga.country,
            causationId: event['eventId'] as string,
            correlationId: saga.correlationId,
            eventType: 'TransferCompleted',
          }),
          payload: {
            transferId: saga.id,
            sourceWalletId: transfer.sourceWalletId,
            destinationWalletId: transfer.destinationWalletId,
            amountCents: transfer.amountCents,
            exchangeRate: transfer.exchangeRate ?? '1',
            receiptId: payload['receiptId'] as string,
            completedAt: now.toISOString(),
          },
        };

        await this.outboxRepository.save(
          { topic: TOPICS.EVENTS.TRANSFER_COMPLETED, key: saga.id, payload: completedEvent as unknown as Record<string, unknown> },
          manager,
        );
        // También publicar al tópico de proyecciones para el read model
        await this.outboxRepository.save(
          { topic: TOPICS.PROJECTIONS.TRANSFER_STATE, key: saga.id, payload: completedEvent as unknown as Record<string, unknown> },
          manager,
        );
      },
    });
  }

  // ============================================================
  // CORE: Transición atómica de saga
  // ============================================================
  //
  // Este método es el corazón del orquestador. Garantiza tres propiedades:
  //
  // 1. IDEMPOTENCIA: Antes de cualquier cambio, marca el eventId como procesado
  //    en `processed_events` (INSERT ON CONFLICT DO NOTHING). Si el mismo evento
  //    llega dos veces (redelivery de Kafka), la segunda vez no hace nada.
  //
  // 2. ATOMICIDAD: El cambio de estado de la saga Y la emisión del siguiente
  //    comando ocurren en la misma transacción DB. Si Kafka falla después del
  //    commit, el OutboxRelay reintenta. Nunca hay estado cambiado sin comando
  //    emitido, ni comando emitido sin estado cambiado.
  //
  // 3. CORRECTITUD DE ESTADO: Verifica que saga.status === expectedStatus antes
  //    de transicionar. Si no coincide, el evento llegó fuera de orden o es un
  //    duplicado tardío — se descarta silenciosamente.
  //
  // WHY no usamos optimistic locking (@VersionColumn) aquí:
  // La idempotencia por processed_events ya previene la doble transición.
  // Agregar versioning crearía falsos conflictos en reintentos legítimos.
  //
  private async transitionSaga(params: {
    sagaId: string;
    triggeringEventId: string;
    expectedStatus: TransferStatus;
    nextStatus: TransferStatus;
    nextStep: SagaStep;
    correlationId: string;
    action: (manager: EntityManager, saga: SagaInstanceEntity) => Promise<void>;
  }): Promise<void> {
    const isDuplicate = await this.processedEventsRepository.checkAndMark(
      params.triggeringEventId,
      'transfer-orchestrator',
    );
    if (isDuplicate) {
      this.logger.debug({ message: 'Duplicate event ignored', eventId: params.triggeringEventId });
      return;
    }

    await this.dataSource.transaction(async (manager) => {
      const sagaRepo = manager.getRepository(SagaInstanceEntity);
      const saga = await sagaRepo.findOne({ where: { id: params.sagaId } });

      if (!saga) {
        this.logger.error({ message: 'Saga not found', sagaId: params.sagaId });
        return;
      }

      // Idempotencia de estado: si la saga ya no está en el estado esperado, ignorar
      if (saga.status !== params.expectedStatus) {
        this.logger.warn({
          message: 'Saga transition skipped: unexpected current state',
          sagaId: params.sagaId,
          currentStatus: saga.status,
          expectedStatus: params.expectedStatus,
          nextStatus: params.nextStatus,
        });
        return;
      }

      // Validar transición con state machine
      SagaStateMachine.transition(saga.status, params.nextStatus);

      // Actualizar estado
      saga.stepHistory = [
        ...saga.stepHistory,
        {
          step: params.nextStep,
          status: SagaStateMachine.isTerminal(params.nextStatus) ? 'COMPLETED' : 'STARTED',
          occurredAt: new Date().toISOString(),
          eventId: params.triggeringEventId,
        },
      ];
      saga.status = params.nextStatus;
      saga.currentStep = params.nextStep;
      saga.lastProcessedEventId = params.triggeringEventId;

      await manager.save(saga);
      await params.action(manager, saga);
    });
  }

  // ============================================================
  // HELPERS
  // ============================================================
  private async markTransferFailed(
    manager: EntityManager,
    transferId: string,
    reason: string,
  ): Promise<void> {
    await manager.update(TransferEntity, { id: transferId }, { status: TransferStatus.FAILED });
    this.logger.warn({ message: 'Transfer marked as FAILED', transferId, reason });
  }

  private async emitTransferFailed(
    manager: EntityManager,
    saga: SagaInstanceEntity,
    failedStep: string,
    reason: string,
    compensated: boolean,
    compensationEventId: string | null,
  ): Promise<void> {
    const event = {
      ...buildEventMetadata({
        sagaId: saga.id,
        country: saga.country,
        causationId: saga.lastProcessedEventId ?? saga.id,
        correlationId: saga.correlationId,
        eventType: 'TransferFailed',
      }),
      payload: { transferId: saga.id, failedStep, reason, compensated, compensationEventId },
    };
    await this.outboxRepository.save(
      { topic: TOPICS.EVENTS.TRANSFER_FAILED, key: saga.id, payload: event as unknown as Record<string, unknown> },
      manager,
    );
    await this.outboxRepository.save(
      { topic: TOPICS.PROJECTIONS.TRANSFER_STATE, key: saga.id, payload: event as unknown as Record<string, unknown> },
      manager,
    );
  }
}
