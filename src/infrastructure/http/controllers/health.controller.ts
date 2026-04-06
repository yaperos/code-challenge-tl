import { Controller, Get } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Kafka } from 'kafkajs';

@Controller('health')
export class HealthController {
  private kafka: Kafka;

  constructor(private readonly dataSource: DataSource) {
    this.kafka = new Kafka({
      clientId: 'yape-health-check',
      brokers: (process.env.KAFKA_BROKERS || 'localhost:9092').split(','),
    });
  }

  @Get()
  async check() {
    let dbStatus = 'disconnected';
    let kafkaStatus = 'disconnected';

    try {
      await this.dataSource.query('SELECT 1');
      dbStatus = 'connected';
    } catch {
      // db not connected
    }

    try {
      const admin = this.kafka.admin();
      await admin.connect();
      await admin.disconnect();
      kafkaStatus = 'connected';
    } catch {
      // kafka not connected
    }

    return {
      status: dbStatus === 'connected' && kafkaStatus === 'connected' ? 'ok' : 'degraded',
      database: dbStatus,
      kafka: kafkaStatus,
    };
  }
}
