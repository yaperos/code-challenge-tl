import { Module, Global } from '@nestjs/common';
import { KafkaProducer } from './kafka.producer';
import { KafkaConsumerFactory } from './kafka-consumer.factory';

@Global()
@Module({
  providers: [KafkaProducer, KafkaConsumerFactory],
  exports: [KafkaProducer, KafkaConsumerFactory],
})
export class KafkaModule {}
