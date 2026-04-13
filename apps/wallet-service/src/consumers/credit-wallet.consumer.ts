import { Controller, Logger } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import { KafkaTopic } from '@contracts/topics';
import { CreditWalletCommand } from '@contracts/commands';
import { WalletService } from '../wallet/wallet.service';
import { WalletEventProducer } from '../producers/wallet-event.producer';

@Controller()
export class CreditWalletConsumer {
  private readonly logger = new Logger(CreditWalletConsumer.name);

  constructor(
    private readonly walletService: WalletService,
    private readonly producer: WalletEventProducer,
  ) {}

  @EventPattern(KafkaTopic.CREDIT_WALLET)
  async handle(@Payload() cmd: CreditWalletCommand): Promise<void> {
    try {
      await this.walletService.credit({
        sagaId: cmd.sagaId,
        walletId: cmd.walletId,
        amount: BigInt(cmd.amount),
      });
      await this.producer.emitCreditSucceeded({
        sagaId: cmd.sagaId,
        walletId: cmd.walletId,
        amount: cmd.amount,
        balanceAfter: '0',
      });
    } catch (error) {
      this.logger.error(`Credit failed for saga ${cmd.sagaId}`, error);
      await this.producer.emitCreditFailed({
        sagaId: cmd.sagaId,
        walletId: cmd.walletId,
        reason: error instanceof Error ? error.message : 'UNKNOWN',
      });
    }
  }
}
