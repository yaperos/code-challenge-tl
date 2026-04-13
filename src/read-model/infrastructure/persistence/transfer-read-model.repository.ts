import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TransferReadModel } from '../../domain/transfer-read-model.interface';

@Injectable()
export class TransferReadModelRepository {
  constructor(private readonly dataSource: DataSource) {}

  async upsert(model: Partial<TransferReadModel> & { transferId: string }): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO transfer_read_model (
        transfer_id, status, source_wallet_id, destination_wallet_id,
        amount_cents, source_currency, destination_currency, exchange_rate,
        source_country, destination_country, current_step, step_history,
        failure_reason, compensated, receipt_id, saga_events,
        created_at, updated_at, completed_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,NOW(),$18)
      ON CONFLICT (transfer_id) DO UPDATE SET
        status         = EXCLUDED.status,
        exchange_rate  = COALESCE(EXCLUDED.exchange_rate, transfer_read_model.exchange_rate),
        current_step   = EXCLUDED.current_step,
        step_history   = EXCLUDED.step_history,
        failure_reason = EXCLUDED.failure_reason,
        compensated    = EXCLUDED.compensated,
        receipt_id     = COALESCE(EXCLUDED.receipt_id, transfer_read_model.receipt_id),
        saga_events    = EXCLUDED.saga_events,
        updated_at     = NOW(),
        completed_at   = COALESCE(EXCLUDED.completed_at, transfer_read_model.completed_at)
      `,
      [
        model.transferId,
        model.status ?? 'PENDING',
        model.sourceWalletId ?? '',
        model.destinationWalletId ?? '',
        model.amountCents ?? '0',
        model.sourceCurrency ?? '',
        model.destinationCurrency ?? '',
        model.exchangeRate ?? null,
        model.sourceCountry ?? '',
        model.destinationCountry ?? '',
        model.currentStep ?? 'CREATE',
        JSON.stringify(model.stepHistory ?? []),
        model.failureReason ?? null,
        model.compensated ?? false,
        model.receiptId ?? null,
        JSON.stringify(model.sagaEvents ?? []),
        model.createdAt ?? new Date().toISOString(),
        model.completedAt ?? null,
      ],
    );
  }

  async findById(transferId: string): Promise<TransferReadModel | null> {
    const rows = await this.dataSource.query<Record<string, unknown>[]>(
      `SELECT * FROM transfer_read_model WHERE transfer_id = $1`,
      [transferId],
    );
    if (!rows || rows.length === 0) return null;
    return this.mapRow(rows[0]);
  }

  private mapRow(row: Record<string, unknown>): TransferReadModel {
    return {
      transferId: row['transfer_id'] as string,
      status: row['status'] as string,
      sourceWalletId: row['source_wallet_id'] as string,
      destinationWalletId: row['destination_wallet_id'] as string,
      amountCents: row['amount_cents'] as string,
      sourceCurrency: (row['source_currency'] as string).trim(),
      destinationCurrency: (row['destination_currency'] as string).trim(),
      exchangeRate: row['exchange_rate'] as string | null,
      sourceCountry: (row['source_country'] as string).trim(),
      destinationCountry: (row['destination_country'] as string).trim(),
      currentStep: row['current_step'] as string,
      stepHistory: (row['step_history'] as Array<{ step: string; status: string; occurredAt: string; eventId: string }>) ?? [],
      failureReason: row['failure_reason'] as string | null,
      compensated: row['compensated'] as boolean,
      receiptId: row['receipt_id'] as string | null,
      sagaEvents: (row['saga_events'] as Array<{ eventId: string; eventType: string; occurredAt: string }>) ?? [],
      createdAt: (row['created_at'] as Date).toISOString(),
      updatedAt: (row['updated_at'] as Date).toISOString(),
      completedAt: row['completed_at']
        ? (row['completed_at'] as Date).toISOString()
        : null,
    };
  }
}
