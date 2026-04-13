import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { KafkaConsumerFactory } from '../../../kafka/kafka-consumer.factory';
import { TOPICS } from '../../../kafka/topics.constants';
import { TransferStateProjector } from '../../application/transfer-state.projector';

@Injectable()
export class ProjectionEventsConsumer implements OnModuleInit {
  private readonly logger = new Logger(ProjectionEventsConsumer.name);

  constructor(
    private readonly consumerFactory: KafkaConsumerFactory,
    private readonly configService: ConfigService,
    private readonly projector: TransferStateProjector,
  ) {}

  async onModuleInit(): Promise<void> {
    const groupId = this.configService.getOrThrow<string>('KAFKA_GROUP_ID_READ_MODEL');

    // El read model escucha TODOS los eventos de negocio para proyectarlos
    await this.consumerFactory.createConsumer({
      groupId,
      topics: [
        TOPICS.PROJECTIONS.TRANSFER_STATE,
        TOPICS.EVENTS.TRANSFER_REQUESTED,
        TOPICS.EVENTS.WALLET_DEBITED,
        TOPICS.EVENTS.WALLET_DEBIT_FAILED,
        TOPICS.EVENTS.WALLET_CREDITED,
        TOPICS.EVENTS.WALLET_CREDIT_FAILED,
        TOPICS.EVENTS.REVERSE_DEBIT_COMPLETED,
        TOPICS.EVENTS.FX_SETTLED,
        TOPICS.EVENTS.FX_SETTLEMENT_FAILED,
        TOPICS.EVENTS.RECEIPT_EMITTED,
        TOPICS.EVENTS.TRANSFER_COMPLETED,
        TOPICS.EVENTS.TRANSFER_FAILED,
      ],
      handler: async (topic, payload) => {
        await this.projector.project(payload);
      },
    });

    this.logger.log('Read model projector consumer started');
  }
}
