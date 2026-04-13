import { Injectable, Logger } from '@nestjs/common';

export interface FxRateResponse {
  rate: number;
  settled: boolean;
}

@Injectable()
export class FxRateProvider {
  private readonly logger = new Logger(FxRateProvider.name);
  private readonly apiUrl = process.env.FX_API_URL;
  private readonly timeoutMs = parseInt(process.env.FX_TIMEOUT_MS ?? '5000');

  async getRate(fromCurrency: string, toCurrency: string): Promise<FxRateResponse> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const url = `${this.apiUrl}?from=${fromCurrency}&to=${toCurrency}`;
      const response = await fetch(url, { signal: controller.signal });

      if (!response.ok) {
        throw new Error(`FX API responded with status ${response.status}`);
      }

      return response.json() as Promise<FxRateResponse>;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        this.logger.error(`FX API timed out after ${this.timeoutMs}ms`);
        throw new FxTimeoutError(this.timeoutMs);
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }
}

export class FxTimeoutError extends Error {
  constructor(public readonly timeoutMs: number) {
    super(`FX API timed out after ${timeoutMs}ms`);
    this.name = 'FxTimeoutError';
  }
}
