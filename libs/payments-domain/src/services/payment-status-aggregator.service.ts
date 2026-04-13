import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  PaymentEntity,
  PaymentProcessingStepEntity,
  PaymentStatus,
  PaymentStepName,
  PaymentStepStatus,
} from '@app/database';

@Injectable()
export class PaymentStatusAggregatorService {
  private readonly logger = new Logger(PaymentStatusAggregatorService.name);

  constructor(private readonly dataSource: DataSource) {}

  async recomputePaymentStatus(paymentId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const payment = await manager.findOne(PaymentEntity, {
        where: { id: paymentId },
      });

      if (!payment) {
        throw new Error(`Payment ${paymentId} not found`);
      }

      const steps = await manager.find(PaymentProcessingStepEntity, {
        where: { paymentId },
      });

      const fraudStep = steps.find((step) => step.stepName === PaymentStepName.FRAUD);
      const ledgerStep = steps.find((step) => step.stepName === PaymentStepName.LEDGER);

      if (!fraudStep || !ledgerStep) {
        throw new Error(`Required processing steps not found for payment ${paymentId}`);
      }

      let nextStatus = PaymentStatus.PENDING;

      if (
        fraudStep.status === PaymentStepStatus.FAILED ||
        ledgerStep.status === PaymentStepStatus.FAILED
      ) {
        nextStatus = PaymentStatus.FAILED;
      } else if (
        fraudStep.status === PaymentStepStatus.COMPLETED &&
        ledgerStep.status === PaymentStepStatus.COMPLETED
      ) {
        nextStatus = PaymentStatus.SETTLED;
      }

      if (payment.status !== nextStatus) {
        const previousStatus = payment.status;
        payment.status = nextStatus;
        await manager.save(payment);

        this.logger.log(
          `Payment ${paymentId} status updated from ${previousStatus} to ${nextStatus}`,
        );
      }
    });
  }
}