import { FraudResult } from '../entities/fraud-result.entity';

export const FRAUD_RESULT_REPOSITORY_PORT = Symbol('FraudResultRepositoryPort');

export interface FraudResultRepositoryPort {
  save(result: FraudResult): Promise<void>;
  existsByPaymentId(paymentId: string): Promise<boolean>;
  findByPaymentId(paymentId: string): Promise<FraudResult | null>;
}
