import { Injectable, Logger } from '@nestjs/common';
import { FxRateProvider, FxTimeoutError } from './fx-rate.provider';
import { buildIdempotencyKey } from '@helpers/idempotency-key.helper';

export type FxSettleResult =
  | { status: 'settled'; rate: number; settledAt: string }
  | { status: 'failed'; reason: string }
  | { status: 'ambiguous'; timeoutMs: number; attemptedAt: string };

@Injectable()
export class FxService {
  private readonly logger = new Logger(FxService.name);

  // In-memory deduplication — evita llamar dos veces a la API externa por el mismo sagaId.
  // En producción reemplazar con Redis o tabla DB para sobrevivir reinicios del servicio.
  private readonly processed = new Map<string, FxSettleResult>();

  constructor(private readonly fxRateProvider: FxRateProvider) {}

  async settle(sagaId: string, fromCurrency: string, toCurrency: string): Promise<FxSettleResult> {
    const idempotencyKey = buildIdempotencyKey(sagaId, 'fx-settle');

    const cached = this.processed.get(idempotencyKey);
    if (cached) {
      this.logger.log(`FX settle ${idempotencyKey} already processed — returning cached result`);
      return cached;
    }

    const result = await this.callProvider(fromCurrency, toCurrency);
    this.processed.set(idempotencyKey, result);
    return result;
  }

  private async callProvider(fromCurrency: string, toCurrency: string): Promise<FxSettleResult> {
    try {
      const { rate } = await this.fxRateProvider.getRate(fromCurrency, toCurrency);
      return { status: 'settled', rate, settledAt: new Date().toISOString() };
    } catch (error) {
      if (error instanceof FxTimeoutError) {
        return {
          status: 'ambiguous',
          timeoutMs: error.timeoutMs,
          attemptedAt: new Date().toISOString(),
        };
      }
      const reason = error instanceof Error ? error.message : 'UNKNOWN';
      this.logger.error(`FX provider error: ${reason}`);
      return { status: 'failed', reason };
    }
  }
}
