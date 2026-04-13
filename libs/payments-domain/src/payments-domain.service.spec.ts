import { Test, TestingModule } from '@nestjs/testing';
import { PaymentsDomainService } from './payments-domain.service';

describe('PaymentsDomainService', () => {
  let service: PaymentsDomainService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [PaymentsDomainService],
    }).compile();

    service = module.get<PaymentsDomainService>(PaymentsDomainService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
