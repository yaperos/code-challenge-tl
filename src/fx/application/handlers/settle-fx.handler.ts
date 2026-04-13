import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { OutboxRepository } from '../../../common/outbox/outbox.repository';
import { ProcessedEventsRepository } from '../../../common/idempotency/processed-events.repository';
import { buildEventMetadata } from '../../../common/events/base.event';
import { TOPICS } from '../../../kafka/topics.constants';

// Exchange rates fijos para el mock (en producción vendría de proveedor externo)
const MOCK_FX_RATES: Record<string, Record<string, string>> = {
  PEN: { MXN: '0.2000', USD: '0.2650', PEN: '1.0000' },
  MXN: { PEN: '5.0000', USD: '0.0580', MXN: '1.0000' },
  USD: { PEN: '3.7700', MXN: '17.2400', USD: '1.0000' },
};

export interface SettleFXCommand {
  commandId: string;
  transferId: string;
  sourceCurrency: string;
  destinationCurrency: string;
  amountCents: string;
  country: string;
  correlationId: string;
}

@Injectable()
export class SettleFXHandler {
  private readonly logger = new Logger(SettleFXHandler.name);
  private readonly failureRate: number;
  private readonly timeoutMs: number;
  private readonly ambiguousMaxRetries: number;
  private readonly retryIntervalMs: number;
  private readonly pendingResolutions = new Map<string, number>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly outboxRepository: OutboxRepository,
    private readonly processedEventsRepository: ProcessedEventsRepository,
    private readonly configService: ConfigService,
  ) {
    this.failureRate = parseFloat(configService.get('FX_PROVIDER_FAILURE_RATE', '0'));
    this.timeoutMs = parseInt(configService.get('FX_TIMEOUT_MS', '5000'), 10);
    this.ambiguousMaxRetries = parseInt(configService.get('FX_AMBIGUOUS_MAX_RETRIES', '3'), 10);
    this.retryIntervalMs = parseInt(configService.get('FX_AMBIGUOUS_RETRY_INTERVAL_MS', '5000'), 10);
  }

  async handle(command: SettleFXCommand): Promise<void> {
    this.logger.log({
      message: 'SettleFX command received',
      transferId: command.transferId,
      sourceCurrency: command.sourceCurrency,
      destinationCurrency: command.destinationCurrency,
    });

    const alreadyProcessed = await this.processedEventsRepository.checkAndMark(
      command.commandId,
      'fx-settle-handler',
    );
    if (alreadyProcessed) {
      this.logger.warn({ message: 'Duplicate FX command ignored', commandId: command.commandId });
      return;
    }

    // Simular timeout/ambiguity según configuración
    if (this.failureRate > 0 && Math.random() < this.failureRate) {
      this.logger.warn({ message: 'FX provider simulated timeout', transferId: command.transferId });
      await this.handleAmbiguousTimeout(command);
      return;
    }

    // Obtener rate y calcular
    const rate = this.getExchangeRate(command.sourceCurrency, command.destinationCurrency);
    if (!rate) {
      await this.publishFXFailed(command, false);
      return;
    }

    const destAmountCents = Math.floor(
      Number(command.amountCents) * parseFloat(rate),
    ).toString();

    await this.dataSource.transaction(async (manager) => {
      const event = {
        ...buildEventMetadata({
          sagaId: command.transferId,
          country: command.country,
          causationId: command.commandId,
          correlationId: command.correlationId,
          eventType: 'FXSettled',
        }),
        payload: {
          transferId: command.transferId,
          sourceCurrency: command.sourceCurrency,
          destinationCurrency: command.destinationCurrency,
          exchangeRate: rate,
          sourceAmountCents: command.amountCents,
          destinationAmountCents: destAmountCents,
          fxProvider: 'mock-provider',
          settledAt: new Date().toISOString(),
        },
      };

      await this.outboxRepository.save(
        { topic: TOPICS.EVENTS.FX_SETTLED, key: command.transferId, payload: event as unknown as Record<string, unknown> },
        manager,
      );
    });

    this.logger.log({
      message: 'FX settled successfully',
      transferId: command.transferId,
      rate,
      destAmountCents,
    });
  }

  private async handleAmbiguousTimeout(command: SettleFXCommand): Promise<void> {
    const retries = this.pendingResolutions.get(command.transferId) ?? 0;

    if (retries >= this.ambiguousMaxRetries) {
      this.logger.error({
        message: 'FX ambiguous state unresolvable — MANUAL_REVIEW required',
        transferId: command.transferId,
      });
      // Enviar como ambiguo irresolvable
      await this.publishFXFailed(command, true);
      this.pendingResolutions.delete(command.transferId);
      return;
    }

    this.pendingResolutions.set(command.transferId, retries + 1);
    this.logger.warn({
      message: `FX ambiguous, will retry in ${this.retryIntervalMs}ms (attempt ${retries + 1}/${this.ambiguousMaxRetries})`,
      transferId: command.transferId,
    });

    // Publicar como ambiguo para que la saga entre en FX_AMBIGUOUS
    await this.publishFXFailed(command, true);

    // Programar reintento de resolución
    setTimeout(async () => {
      this.logger.log({ message: 'FX ambiguous resolution retry', transferId: command.transferId });
      const rate = this.getExchangeRate(command.sourceCurrency, command.destinationCurrency);
      if (rate) {
        const destAmountCents = Math.floor(Number(command.amountCents) * parseFloat(rate)).toString();
        await this.dataSource.transaction(async (manager) => {
          const event = {
            ...buildEventMetadata({
              sagaId: command.transferId,
              country: command.country,
              causationId: command.commandId,
              correlationId: command.correlationId,
              eventType: 'FXSettled',
            }),
            payload: {
              transferId: command.transferId,
              sourceCurrency: command.sourceCurrency,
              destinationCurrency: command.destinationCurrency,
              exchangeRate: rate,
              sourceAmountCents: command.amountCents,
              destinationAmountCents: destAmountCents,
              fxProvider: 'mock-provider-resolution',
              settledAt: new Date().toISOString(),
            },
          };
          await this.outboxRepository.save(
            { topic: TOPICS.EVENTS.FX_SETTLED, key: command.transferId, payload: event as unknown as Record<string, unknown> },
            manager,
          );
        });
        this.pendingResolutions.delete(command.transferId);
      }
    }, this.retryIntervalMs);
  }

  private async publishFXFailed(command: SettleFXCommand, isAmbiguous: boolean): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const event = {
        ...buildEventMetadata({
          sagaId: command.transferId,
          country: command.country,
          causationId: command.commandId,
          correlationId: command.correlationId,
          eventType: 'FXSettlementFailed',
        }),
        payload: {
          transferId: command.transferId,
          reason: isAmbiguous ? 'TIMEOUT' : 'RATE_UNAVAILABLE',
          isAmbiguous,
          retryable: isAmbiguous,
        },
      };
      await this.outboxRepository.save(
        { topic: TOPICS.EVENTS.FX_SETTLEMENT_FAILED, key: command.transferId, payload: event as unknown as Record<string, unknown> },
        manager,
      );
    });
  }

  private getExchangeRate(from: string, to: string): string | null {
    const fromNorm = from.trim().toUpperCase();
    const toNorm = to.trim().toUpperCase();
    return MOCK_FX_RATES[fromNorm]?.[toNorm] ?? null;
  }
}
