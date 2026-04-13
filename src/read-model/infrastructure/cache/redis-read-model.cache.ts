import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { TransferReadModel } from '../../domain/transfer-read-model.interface';

const CACHE_TTL_SECONDS = 3600; // 1 hora
const KEY_PREFIX = 'transfer:rm:';

@Injectable()
export class RedisReadModelCache implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisReadModelCache.name);
  private client!: Redis;

  constructor(private readonly configService: ConfigService) {}

  onModuleInit(): void {
    const redisUrl = this.configService.getOrThrow<string>('REDIS_URL');
    this.client = new Redis(redisUrl, {
      lazyConnect: false,
      retryStrategy: (times) => Math.min(times * 100, 3000),
    });
    this.client.on('connect', () => this.logger.log('Redis connected'));
    this.client.on('error', (err) => this.logger.error('Redis error', err));
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit();
  }

  async get(transferId: string): Promise<TransferReadModel | null> {
    try {
      const raw = await this.client.get(`${KEY_PREFIX}${transferId}`);
      return raw ? (JSON.parse(raw) as TransferReadModel) : null;
    } catch {
      return null;
    }
  }

  async set(model: TransferReadModel): Promise<void> {
    try {
      await this.client.setex(
        `${KEY_PREFIX}${model.transferId}`,
        CACHE_TTL_SECONDS,
        JSON.stringify(model),
      );
    } catch (err) {
      this.logger.warn({ message: 'Redis set failed', transferId: model.transferId, err });
    }
  }

  async invalidate(transferId: string): Promise<void> {
    await this.client.del(`${KEY_PREFIX}${transferId}`);
  }
}
