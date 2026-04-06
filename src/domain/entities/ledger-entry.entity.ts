import { v4 as uuidv4 } from 'uuid';
import { Money } from '../value-objects/money.vo';

export class LedgerEntry {
  readonly id: string;
  readonly paymentId: string;
  readonly debitAccount: string | null;
  readonly creditAccount: string | null;
  readonly amount: Money;
  readonly createdAt: Date;

  private constructor(props: {
    id: string;
    paymentId: string;
    debitAccount: string | null;
    creditAccount: string | null;
    amount: Money;
    createdAt: Date;
  }) {
    this.id = props.id;
    this.paymentId = props.paymentId;
    this.debitAccount = props.debitAccount;
    this.creditAccount = props.creditAccount;
    this.amount = props.amount;
    this.createdAt = props.createdAt;
  }

  static createPair(
    paymentId: string,
    debitAccount: string,
    creditAccount: string,
    money: Money,
  ): [LedgerEntry, LedgerEntry] {
    const now = new Date();
    const debit = new LedgerEntry({
      id: uuidv4(),
      paymentId,
      debitAccount,
      creditAccount: null,
      amount: money,
      createdAt: now,
    });
    const credit = new LedgerEntry({
      id: uuidv4(),
      paymentId,
      debitAccount: null,
      creditAccount,
      amount: money,
      createdAt: now,
    });
    return [debit, credit];
  }
}
