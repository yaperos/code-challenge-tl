import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { KafkaConsumerFactory } from '../../kafka/kafka-consumer.factory';
import { TOPICS } from '../../kafka/topics.constants';
import { DebitWalletHandler, DebitWalletCommand } from '../application/handlers/debit-wallet.handler';
import { CreditWalletHandler, CreditWalletCommand } from '../application/handlers/credit-wallet.handler';
import { ReverseDebitHandler, ReverseDebitCommand } from '../application/handlers/reverse-debit.handler';

@Injectable()
export class WalletCommandsConsumer implements OnModuleInit {
  private readonly logger = new Logger(WalletCommandsConsumer.name);

  constructor(
    private readonly consumerFactory: KafkaConsumerFactory,
    private readonly configService: ConfigService,
    private readonly debitHandler: DebitWalletHandler,
    private readonly creditHandler: CreditWalletHandler,
    private readonly reverseHandler: ReverseDebitHandler,
  ) {}

  async onModuleInit(): Promise<void> {
    const groupId = this.configService.getOrThrow<string>('KAFKA_GROUP_ID_WALLET');
    await this.consumerFactory.createConsumer({
      groupId,
      topics: [
        TOPICS.COMMANDS.DEBIT_WALLET,
        TOPICS.COMMANDS.CREDIT_WALLET,
        TOPICS.COMMANDS.REVERSE_DEBIT,
      ],
      handler: async (topic, payload) => {
        switch (topic) {
          case TOPICS.COMMANDS.DEBIT_WALLET:
            await this.debitHandler.handle(payload as unknown as DebitWalletCommand);
            break;
          case TOPICS.COMMANDS.CREDIT_WALLET:
            await this.creditHandler.handle(payload as unknown as CreditWalletCommand);
            break;
          case TOPICS.COMMANDS.REVERSE_DEBIT:
            await this.reverseHandler.handle(payload as unknown as ReverseDebitCommand);
            break;
          default:
            this.logger.warn({ message: 'Unknown topic in wallet consumer', topic });
        }
      },
    });
  }
}
