import { Injectable, BadRequestException } from '@nestjs/common';
import { TransferSagaOrchestrator } from '../saga/transfer-saga.orchestrator';
import { TransferSagaRepository } from '../saga/transfer-saga.repository';
import { TransferSagaEntity } from '../saga/transfer-saga.entity';
import { SagaState } from '../saga/transfer-saga.states';
import { generateSagaId } from '@helpers/saga-id.helper';
import { buildIdempotencyKey } from '@helpers/idempotency-key.helper';
import { toCents } from '@helpers/money.helper';
import { CreateTransferDto } from './transfer.dto';

@Injectable()
export class TransferService {
  constructor(
    private readonly orchestrator: TransferSagaOrchestrator,
    private readonly sagaRepo: TransferSagaRepository,
  ) {}

  async initiate(dto: CreateTransferDto): Promise<{ sagaId: string }> {
    if (dto.debitWalletId === dto.creditWalletId) {
      throw new BadRequestException('debitWalletId and creditWalletId must be different');
    }

    const sagaId = generateSagaId();
    const idempotencyKey = buildIdempotencyKey(sagaId, 'init');

    const existing = await this.sagaRepo.findByIdempotencyKey(idempotencyKey);
    if (existing) return { sagaId: existing.id };

    const saga = new TransferSagaEntity();
    saga.id = sagaId;
    saga.idempotencyKey = idempotencyKey;
    saga.state = SagaState.PENDING;
    saga.debitWalletId = dto.debitWalletId;
    saga.creditWalletId = dto.creditWalletId;
    saga.amount = toCents(dto.amount).toString();
    saga.currency = dto.currency.toUpperCase();
    saga.failureReason = null;
    saga.fxRate = null;

    await this.orchestrator.start(saga);
    return { sagaId };
  }
}
