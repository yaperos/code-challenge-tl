import { Controller, Get } from '@nestjs/common';
import { OutboxRelayService } from './outbox-relay.service';

@Controller()
export class OutboxRelayController {
  constructor(private readonly outboxRelayService: OutboxRelayService) {}

  @Get()
  getHello(): string {
    return this.outboxRelayService.getHello();
  }
}
