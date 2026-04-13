import { Controller, Inject, Logger, OnModuleInit } from '@nestjs/common';
import { EventPattern, Payload, ClientKafka } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { KafkaTopic } from '@contracts/topics';
import { EmitReceiptCommand } from '@contracts/commands';
import { ReceiptEmittedEvent } from '@contracts/events';
import { ReceiptService } from '../receipt/receipt.service';

@Controller()
export class EmitReceiptConsumer implements OnModuleInit {
  private readonly logger = new Logger(EmitReceiptConsumer.name);

  constructor(
    private readonly receiptService: ReceiptService,
    @Inject('KAFKA_CLIENT') private readonly kafka: ClientKafka,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.kafka.connect();
  }

  @EventPattern(KafkaTopic.EMIT_RECEIPT)
  async handle(@Payload() cmd: EmitReceiptCommand): Promise<void> {
    try {
      const { receiptId, alreadyEmitted } = await this.receiptService.emit(cmd);

      if (alreadyEmitted) return;

      const event: ReceiptEmittedEvent = {
        sagaId: cmd.sagaId,
        receiptId,
        emittedAt: new Date().toISOString(),
      };
      await firstValueFrom(this.kafka.emit(KafkaTopic.RECEIPT_EMITTED, event));
    } catch (error) {
      this.logger.error(`Failed to emit receipt for saga ${cmd.sagaId}`, error);
      throw error; // Kafka reintentará el mensaje
    }
  }
}
