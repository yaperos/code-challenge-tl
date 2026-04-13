import { Injectable, NotFoundException } from '@nestjs/common';
import { TransferReadModelRepository } from '../read-model/transfer-read-model.repository';
import { TransferReadModelEntity } from '../read-model/transfer-read-model.entity';
import { fromCents } from '@helpers/money.helper';

export interface TransferQueryResult {
  sagaId: string;
  status: string;
  debitWalletId: string;
  creditWalletId: string;
  amount: number;
  currency: string;
  fxRate: number | null;
  receiptId: string | null;
  failureReason: string | null;
  updatedAt: Date;
  _consistency: {
    // El read model se actualiza vía proyección de eventos Kafka.
    // La ventana de inconsistencia es el lag del consumer group query-service-group.
    // En condiciones normales < 500ms. Monitorear con kafka.consumer.lag en métricas.
    model: 'eventual';
    eventVersion: number;
  };
}

@Injectable()
export class TransferQueryService {
  constructor(private readonly readModelRepo: TransferReadModelRepository) {}

  async findBySagaId(sagaId: string): Promise<TransferQueryResult> {
    const model = await this.readModelRepo.findBySagaId(sagaId);
    if (!model) throw new NotFoundException(`Transfer ${sagaId} not found`);
    return this.toResult(model);
  }

  private toResult(model: TransferReadModelEntity): TransferQueryResult {
    return {
      sagaId: model.sagaId,
      status: model.status,
      debitWalletId: model.debitWalletId,
      creditWalletId: model.creditWalletId,
      amount: fromCents(BigInt(model.amount)),
      currency: model.currency,
      fxRate: model.fxRate,
      receiptId: model.receiptId,
      failureReason: model.failureReason,
      updatedAt: model.updatedAt,
      _consistency: {
        model: 'eventual',
        eventVersion: model.eventVersion,
      },
    };
  }
}
