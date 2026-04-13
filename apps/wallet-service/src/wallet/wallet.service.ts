import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { WalletRepository } from './wallet.repository';
import { WalletOperationEntity, OperationType } from './wallet-operation.entity';
import { subtractMoney, addMoney } from '@helpers/money.helper';
import { buildIdempotencyKey } from '@helpers/idempotency-key.helper';

interface WalletOperationParams {
  sagaId: string;
  walletId: string;
  amount: bigint;
}

@Injectable()
export class WalletService {
  private readonly logger = new Logger(WalletService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly walletRepo: WalletRepository,
  ) {}

  async debit(params: WalletOperationParams): Promise<void> {
    const idempotencyKey = buildIdempotencyKey(params.sagaId, 'debit');
    await this.executeOperation(idempotencyKey, params, OperationType.DEBIT);
  }

  async credit(params: WalletOperationParams): Promise<void> {
    const idempotencyKey = buildIdempotencyKey(params.sagaId, 'credit');
    await this.executeOperation(idempotencyKey, params, OperationType.CREDIT);
  }

  async reverseDebit(params: WalletOperationParams): Promise<void> {
    const idempotencyKey = buildIdempotencyKey(params.sagaId, 'reverse-debit');
    await this.executeOperation(idempotencyKey, params, OperationType.REVERSE_DEBIT);
  }

  // Toda la operación ocurre en una única transacción local:
  // 1. Verifica idempotencia (INSERT de la operación — falla si ya existe)
  // 2. Adquiere lock pesimista sobre el wallet (SELECT FOR UPDATE)
  // 3. Valida y actualiza el balance
  // Si cualquier paso falla, la transacción entera hace rollback — ACID garantizado.
  private async executeOperation(
    idempotencyKey: string,
    params: WalletOperationParams,
    type: OperationType,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const alreadyProcessed = await manager.findOneBy(WalletOperationEntity, {
        idempotencyKey,
      });
      if (alreadyProcessed) {
        this.logger.log(`Operation ${idempotencyKey} already processed — skipping`);
        return;
      }

      const wallet = await this.walletRepo.findByIdForUpdate(params.walletId, manager);
      if (!wallet) throw new Error(`Wallet ${params.walletId} not found`);

      const currentBalance = BigInt(wallet.balance);

      if (type === OperationType.DEBIT) {
        wallet.balance = subtractMoney(currentBalance, params.amount).toString();
      } else {
        wallet.balance = addMoney(currentBalance, params.amount).toString();
      }

      const operation = new WalletOperationEntity();
      operation.idempotencyKey = idempotencyKey;
      operation.walletId = params.walletId;
      operation.type = type;
      operation.amount = params.amount.toString();

      await this.walletRepo.saveWithManager(wallet, manager);
      await manager.save(WalletOperationEntity, operation);
    });
  }
}
