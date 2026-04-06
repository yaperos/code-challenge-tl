import { v4 as uuidv4 } from 'uuid';

export class FraudResult {
  readonly id: string;
  readonly paymentId: string;
  readonly riskScore: string;
  readonly approved: boolean;
  readonly evaluatedAt: Date;

  private constructor(props: {
    id: string;
    paymentId: string;
    riskScore: string;
    approved: boolean;
    evaluatedAt: Date;
  }) {
    this.id = props.id;
    this.paymentId = props.paymentId;
    this.riskScore = props.riskScore;
    this.approved = props.approved;
    this.evaluatedAt = props.evaluatedAt;
  }

  static create(props: {
    paymentId: string;
    riskScore: string;
    approved: boolean;
  }): FraudResult {
    return new FraudResult({
      id: uuidv4(),
      paymentId: props.paymentId,
      riskScore: props.riskScore,
      approved: props.approved,
      evaluatedAt: new Date(),
    });
  }
}
