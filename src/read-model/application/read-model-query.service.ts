import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { RedisReadModelCache } from '../infrastructure/cache/redis-read-model.cache';
import { TransferReadModelRepository } from '../infrastructure/persistence/transfer-read-model.repository';
import { TransferReadModel } from '../domain/transfer-read-model.interface';

@Injectable()
export class ReadModelQueryService {
  private readonly logger = new Logger(ReadModelQueryService.name);

  constructor(
    private readonly cache: RedisReadModelCache,
    private readonly repository: TransferReadModelRepository,
    private readonly dataSource: DataSource,
  ) {}

  async findById(transferId: string): Promise<TransferReadModel | null> {
    // 1. Buscar en Redis (< 5ms)
    const cached = await this.cache.get(transferId);
    if (cached) {
      this.logger.debug({ message: 'Read model cache hit', transferId });
      return cached;
    }

    // 2. Fallback a PostgreSQL (< 50ms)
    this.logger.debug({ message: 'Read model cache miss, querying DB', transferId });
    const fromDb = await this.repository.findById(transferId);
    if (fromDb) {
      await this.cache.set(fromDb);
    }
    return fromDb;
  }

  async getWalletBalance(walletId: string): Promise<{ walletId: string; balanceCents: string; currency: string; version: number } | null> {
    const rows = await this.dataSource.query<Record<string, unknown>[]>(
      `SELECT id, balance_cents, currency, version FROM wallets WHERE id = $1`,
      [walletId],
    );
    if (!rows || rows.length === 0) return null;
    const row = rows[0];
    return {
      walletId: row['id'] as string,
      balanceCents: row['balance_cents'] as string,
      currency: (row['currency'] as string).trim(),
      version: row['version'] as number,
    };
  }
}
