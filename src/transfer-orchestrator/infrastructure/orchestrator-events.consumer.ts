import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { KafkaConsumerFactory } from '../../kafka/kafka-consumer.factory';
import { TOPICS } from '../../kafka/topics.constants';
import { TransferOrchestratorService } from '../application/services/transfer-orchestrator.service';

@Injectable()
export class OrchestratorEventsConsumer implements OnModuleInit {
  private readonly logger = new Logger(OrchestratorEventsConsumer.name);

  constructor(
    private readonly consumerFactory: KafkaConsumerFactory,
    private readonly configService: ConfigService,
    private readonly orchestratorService: TransferOrchestratorService,
  ) {}

  async onModuleInit(): Promise<void> {
    const groupId = this.configService.getOrThrow<string>('KAFKA_GROUP_ID_ORCHESTRATOR');

    await this.consumerFactory.createConsumer({
      groupId,
      topics: [
        TOPICS.EVENTS.TRANSFER_REQUESTED,
        TOPICS.EVENTS.WALLET_DEBITED,
        TOPICS.EVENTS.WALLET_DEBIT_FAILED,
        TOPICS.EVENTS.WALLET_CREDITED,
        TOPICS.EVENTS.WALLET_CREDIT_FAILED,
        TOPICS.EVENTS.REVERSE_DEBIT_COMPLETED,
        TOPICS.EVENTS.FX_SETTLED,
        TOPICS.EVENTS.FX_SETTLEMENT_FAILED,
        TOPICS.EVENTS.RECEIPT_EMITTED,
      ],
      handler: async (topic, payload) => {
        this.logger.debug({ message: 'Orchestrator received event', topic, sagaId: payload['sagaId'] });

        switch (topic) {
          case TOPICS.EVENTS.TRANSFER_REQUESTED:
            await this.orchestratorService.onTransferRequested(payload);
            break;
          case TOPICS.EVENTS.WALLET_DEBITED:
            await this.orchestratorService.onWalletDebited(payload);
            break;
          case TOPICS.EVENTS.WALLET_DEBIT_FAILED:
            await this.orchestratorService.onWalletDebitFailed(payload);
            break;
          case TOPICS.EVENTS.WALLET_CREDITED:
            await this.orchestratorService.onWalletCredited(payload);
            break;
          case TOPICS.EVENTS.WALLET_CREDIT_FAILED:
            await this.orchestratorService.onWalletCreditFailed(payload);
            break;
          case TOPICS.EVENTS.REVERSE_DEBIT_COMPLETED:
            await this.orchestratorService.onReverseDebitCompleted(payload);
            break;
          case TOPICS.EVENTS.FX_SETTLED:
            await this.orchestratorService.onFXSettled(payload);
            break;
          case TOPICS.EVENTS.FX_SETTLEMENT_FAILED:
            await this.orchestratorService.onFXSettlementFailed(payload);
            break;
          case TOPICS.EVENTS.RECEIPT_EMITTED:
            await this.orchestratorService.onReceiptEmitted(payload);
            break;
          default:
            this.logger.warn({ message: 'Unhandled topic in orchestrator', topic });
        }
      },
    });
  }
}
