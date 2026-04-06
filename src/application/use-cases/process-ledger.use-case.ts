import { Inject, Injectable, Logger } from "@nestjs/common";
import { LedgerEntry } from "../../domain/entities/ledger-entry.entity";
import { Money } from "../../domain/value-objects/money.vo";
import {
  CONSUMER_ACK_REPOSITORY_PORT,
  ConsumerAckRepositoryPort,
} from "../../domain/ports/consumer-ack.repository.port";
import { UNIT_OF_WORK, UnitOfWork } from "../../domain/ports/unit-of-work.port";
import { OutboxEvent } from "../../domain/entities/outbox-event.entity";
import { v4 as uuidv4 } from 'uuid';
import { topic } from '../../domain/topics';

export interface LedgerEventInput {
  eventId: string;
  paymentId: string;
  amount: number;
  currency: string;
  country: string;
}

@Injectable()
export class ProcessLedgerUseCase {
  private readonly logger = new Logger(ProcessLedgerUseCase.name);

  constructor(
    @Inject(CONSUMER_ACK_REPOSITORY_PORT)
    private readonly consumerAckRepo: ConsumerAckRepositoryPort,
    @Inject(UNIT_OF_WORK)
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(input: LedgerEventInput): Promise<void> {
    const alreadyProcessed = await this.consumerAckRepo.exists(
      input.eventId,
      "ledger",
    );
    if (alreadyProcessed) {
      this.logger.log(
        `Event ${input.eventId} already processed by ledger consumer, skipping`,
      );
      return;
    }

    const money = Money.of(input.amount, input.currency);
    const debitAccount = `wallet:${input.country}:outgoing`;
    const creditAccount = `wallet:${input.country}:incoming`;

    const [debitEntry, creditEntry] = LedgerEntry.createPair(
      input.paymentId,
      debitAccount,
      creditAccount,
      money,
    );

    const outboxEvent = OutboxEvent.create({
      aggregateId: input.paymentId,
      topic: topic('LEDGER_POSTED', input.country),
      payload: {
        eventId: uuidv4(),
        paymentId: input.paymentId,
        country: input.country,
        debitEntryId: debitEntry.id,
        creditEntryId: creditEntry.id,
        postedAt: new Date().toISOString(),
      },
    });

    await this.unitOfWork.start();
    try {
      const ledgerRepo = this.unitOfWork.getLedgerRepository();
      const ackRepo = this.unitOfWork.getConsumerAckRepository();
      const outboxRepo = this.unitOfWork.getOutboxRepository();

      await ledgerRepo.savePair([debitEntry, creditEntry]);
      await ackRepo.save(input.eventId, "ledger");
      await outboxRepo.save(outboxEvent);

      await this.unitOfWork.commit();
    } catch (error) {
      await this.unitOfWork.rollback();
      throw error;
    }

    this.logger.log(`Ledger entries created for payment ${input.paymentId}`);
  }
}
