import { Injectable, Logger } from '@nestjs/common';
import { PaymentCreatedEvent } from '../common/events.js';

@Injectable()
export class NotifyService {
  private readonly logger = new Logger(NotifyService.name);

  async processEvent(event: PaymentCreatedEvent): Promise<void> {
    this.logger.log(
      `Notification sent for payment ${event.paymentId} to sender=${event.senderId}, receiver=${event.receiverId}`,
    );
  }
}
