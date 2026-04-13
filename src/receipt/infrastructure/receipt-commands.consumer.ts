import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { KafkaConsumerFactory } from '../../kafka/kafka-consumer.factory';
import { TOPICS } from '../../kafka/topics.constants';
import { EmitReceiptHandler, EmitReceiptCommand } from '../application/handlers/emit-receipt.handler';

@Injectable()
export class ReceiptCommandsConsumer implements OnModuleInit {
  constructor(
    private readonly consumerFactory: KafkaConsumerFactory,
    private readonly configService: ConfigService,
    private readonly emitReceiptHandler: EmitReceiptHandler,
  ) {}

  async onModuleInit(): Promise<void> {
    const groupId = this.configService.getOrThrow<string>('KAFKA_GROUP_ID_RECEIPT');
    await this.consumerFactory.createConsumer({
      groupId,
      topics: [TOPICS.COMMANDS.EMIT_RECEIPT],
      handler: async (_topic, payload) => {
        await this.emitReceiptHandler.handle(payload as unknown as EmitReceiptCommand);
      },
    });
  }
}
