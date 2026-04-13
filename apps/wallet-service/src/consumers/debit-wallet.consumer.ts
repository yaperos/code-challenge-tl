import { Controller, Logger } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import { KafkaTopic } from '@contracts/topics';
import { DebitWalletCommand } from '@contracts/commands';
import { WalletService } from '../wallet/wallet.service';
import { WalletEventProducer } from '../producers/wallet-event.producer';

@Controller()
export class DebitWalletConsumer {
  private readonly logger = new Logger(DebitWalletConsumer.name);

  constructor(
    private readonly walletService: WalletService,
    private readonly producer: WalletEventProducer,
  ) {}

  @EventPattern(KafkaTopic.DEBIT_WALLET)
  async handle(@Payload() cmd: DebitWalletCommand): Promise<void> {
    try {
      await this.walletService.debit({
        sagaId: cmd.sagaId,
        walletId: cmd.walletId,
        amount: BigInt(cmd.amount),
      });
      await this.producer.emitDebitSucceeded({
        sagaId: cmd.sagaId,
        walletId: cmd.walletId,
        amount: cmd.amount,
        balanceAfter: '0', // el balance real lo tiene la DB — este campo es informativo
      });
    } catch (error) {
      this.logger.error(`Debit failed for saga ${cmd.sagaId}`, error);
      await this.producer.emitDebitFailed({
        sagaId: cmd.sagaId,
        walletId: cmd.walletId,
        reason: error instanceof Error ? error.message : 'UNKNOWN',
      });
    }
  }
}
