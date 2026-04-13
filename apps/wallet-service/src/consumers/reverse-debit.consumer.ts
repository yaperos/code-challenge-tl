import { Controller, Logger } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import { KafkaTopic } from '@contracts/topics';
import { ReverseDebitCommand } from '@contracts/commands';
import { WalletService } from '../wallet/wallet.service';

@Controller()
export class ReverseDebitConsumer {
  private readonly logger = new Logger(ReverseDebitConsumer.name);

  constructor(private readonly walletService: WalletService) {}

  @EventPattern(KafkaTopic.REVERSE_DEBIT)
  async handle(@Payload() cmd: ReverseDebitCommand): Promise<void> {
    try {
      await this.walletService.reverseDebit({
        sagaId: cmd.sagaId,
        walletId: cmd.walletId,
        amount: BigInt(cmd.amount),
      });
      this.logger.log(`ReverseDebit completed for saga ${cmd.sagaId} — reason: ${cmd.reason}`);
    } catch (error) {
      // ReverseDebit fallido es crítico — el balance quedó inconsistente.
      // Se loguea como error severo para alerting. No hay compensación de la compensación.
      this.logger.error(`ReverseDebit FAILED for saga ${cmd.sagaId} — MANUAL INTERVENTION REQUIRED`, error);
    }
  }
}
