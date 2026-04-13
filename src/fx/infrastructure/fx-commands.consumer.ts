import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { KafkaConsumerFactory } from '../../kafka/kafka-consumer.factory';
import { TOPICS } from '../../kafka/topics.constants';
import { SettleFXHandler, SettleFXCommand } from '../application/handlers/settle-fx.handler';

@Injectable()
export class FxCommandsConsumer implements OnModuleInit {
  constructor(
    private readonly consumerFactory: KafkaConsumerFactory,
    private readonly configService: ConfigService,
    private readonly settleFxHandler: SettleFXHandler,
  ) {}

  async onModuleInit(): Promise<void> {
    const groupId = this.configService.getOrThrow<string>('KAFKA_GROUP_ID_FX');
    await this.consumerFactory.createConsumer({
      groupId,
      topics: [TOPICS.COMMANDS.SETTLE_FX],
      handler: async (_topic, payload) => {
        await this.settleFxHandler.handle(payload as unknown as SettleFXCommand);
      },
    });
  }
}
