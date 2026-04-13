import { Controller, Inject, Logger, OnModuleInit } from '@nestjs/common';
import { EventPattern, Payload, ClientKafka } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { KafkaTopic } from '@contracts/topics';
import { SettleFxCommand } from '@contracts/commands';
import { FxSettledEvent, FxFailedEvent, FxAmbiguousEvent } from '@contracts/events';
import { FxService } from '../fx/fx.service';

@Controller()
export class SettleFxConsumer implements OnModuleInit {
  private readonly logger = new Logger(SettleFxConsumer.name);

  constructor(
    private readonly fxService: FxService,
    @Inject('KAFKA_CLIENT') private readonly kafka: ClientKafka,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.kafka.connect();
  }

  @EventPattern(KafkaTopic.SETTLE_FX)
  async handle(@Payload() cmd: SettleFxCommand): Promise<void> {
    const result = await this.fxService.settle(
      cmd.sagaId,
      cmd.fromCurrency,
      cmd.toCurrency,
    );

    if (result.status === 'settled') {
      const event: FxSettledEvent = {
        sagaId: cmd.sagaId,
        fromCurrency: cmd.fromCurrency,
        toCurrency: cmd.toCurrency,
        rate: result.rate,
        settledAt: result.settledAt,
      };
      await firstValueFrom(this.kafka.emit(KafkaTopic.FX_SETTLED, event));
      return;
    }

    if (result.status === 'ambiguous') {
      const event: FxAmbiguousEvent = {
        sagaId: cmd.sagaId,
        timeoutMs: result.timeoutMs,
        attemptedAt: result.attemptedAt,
      };
      await firstValueFrom(this.kafka.emit(KafkaTopic.FX_AMBIGUOUS, event));
      this.logger.error(`FX ambiguous for saga ${cmd.sagaId} — timeout after ${result.timeoutMs}ms`);
      return;
    }

    const event: FxFailedEvent = {
      sagaId: cmd.sagaId,
      reason: result.reason,
    };
    await firstValueFrom(this.kafka.emit(KafkaTopic.FX_FAILED, event));
    this.logger.warn(`FX failed for saga ${cmd.sagaId}: ${result.reason}`);
  }
}
