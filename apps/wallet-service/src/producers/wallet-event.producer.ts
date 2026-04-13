import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ClientKafka } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { KafkaTopic } from '@contracts/topics';
import {
  DebitSucceededEvent,
  DebitFailedEvent,
  CreditSucceededEvent,
  CreditFailedEvent,
} from '@contracts/events';

@Injectable()
export class WalletEventProducer implements OnModuleInit {
  constructor(@Inject('KAFKA_CLIENT') private readonly kafka: ClientKafka) {}

  async onModuleInit(): Promise<void> {
    await this.kafka.connect();
  }

  async emitDebitSucceeded(event: DebitSucceededEvent): Promise<void> {
    await firstValueFrom(this.kafka.emit(KafkaTopic.DEBIT_SUCCEEDED, event));
  }

  async emitDebitFailed(event: DebitFailedEvent): Promise<void> {
    await firstValueFrom(this.kafka.emit(KafkaTopic.DEBIT_FAILED, event));
  }

  async emitCreditSucceeded(event: CreditSucceededEvent): Promise<void> {
    await firstValueFrom(this.kafka.emit(KafkaTopic.CREDIT_SUCCEEDED, event));
  }

  async emitCreditFailed(event: CreditFailedEvent): Promise<void> {
    await firstValueFrom(this.kafka.emit(KafkaTopic.CREDIT_FAILED, event));
  }
}
