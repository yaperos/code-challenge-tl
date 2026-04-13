import { Injectable } from '@nestjs/common';

@Injectable()
export class OutboxRelayService {
  getHello(): string {
    return 'Hello World!';
  }
}
