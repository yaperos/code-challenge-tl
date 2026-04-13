import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ReceiptEntity } from './receipt.entity';
import { generateSagaId } from '@helpers/saga-id.helper';
import { EmitReceiptCommand } from '@contracts/commands';

export interface EmitReceiptResult {
  receiptId: string;
  alreadyEmitted: boolean;
}

@Injectable()
export class ReceiptService {
  private readonly logger = new Logger(ReceiptService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  // Un receipt por saga — la unicidad se garantiza por sagaId, no por receiptId.
  async emit(cmd: EmitReceiptCommand): Promise<EmitReceiptResult> {
    return this.dataSource.transaction(async (manager) => {
      const existing = await manager
        .getRepository(ReceiptEntity)
        .findOneBy({ sagaId: cmd.sagaId });

      if (existing) {
        this.logger.log(`Receipt for saga ${cmd.sagaId} already emitted — skipping`);
        return { receiptId: existing.id, alreadyEmitted: true };
      }

      const receipt = new ReceiptEntity();
      receipt.id = generateSagaId();
      receipt.sagaId = cmd.sagaId;
      receipt.debitWalletId = cmd.debitWalletId;
      receipt.creditWalletId = cmd.creditWalletId;
      receipt.amount = cmd.amount.toString();
      receipt.currency = cmd.currency;
      receipt.fxRate = cmd.fxRate;

      await manager.save(ReceiptEntity, receipt);
      this.logger.log(`Receipt ${receipt.id} emitted for saga ${cmd.sagaId}`);
      return { receiptId: receipt.id, alreadyEmitted: false };
    });
  }
}
