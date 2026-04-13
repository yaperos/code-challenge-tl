import { Test, TestingModule } from '@nestjs/testing';
import { OutboxRelayController } from './outbox-relay.controller';
import { OutboxRelayService } from './outbox-relay.service';

describe('OutboxRelayController', () => {
  let outboxRelayController: OutboxRelayController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [OutboxRelayController],
      providers: [OutboxRelayService],
    }).compile();

    outboxRelayController = app.get<OutboxRelayController>(OutboxRelayController);
  });

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(outboxRelayController.getHello()).toBe('Hello World!');
    });
  });
});
