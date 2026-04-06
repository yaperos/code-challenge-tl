import { ProcessFraudUseCase } from '../../../src/application/use-cases/process-fraud.use-case';
import { ConsumerAckRepositoryPort } from '../../../src/domain/ports/consumer-ack.repository.port';
import { OutboxRepositoryPort } from '../../../src/domain/ports/outbox.repository.port';
import { FraudResultRepositoryPort } from '../../../src/domain/ports/fraud-result.repository.port';
import { UnitOfWork } from '../../../src/domain/ports/unit-of-work.port';

describe('ProcessFraudUseCase', () => {
  let useCase: ProcessFraudUseCase;
  let mockConsumerAckRepo: jest.Mocked<ConsumerAckRepositoryPort>;
  let mockTxConsumerAckRepo: jest.Mocked<ConsumerAckRepositoryPort>;
  let mockOutboxRepo: jest.Mocked<OutboxRepositoryPort>;
  let mockFraudResultRepo: jest.Mocked<FraudResultRepositoryPort>;
  let mockUnitOfWork: jest.Mocked<UnitOfWork>;

  beforeEach(() => {
    mockConsumerAckRepo = {
      exists: jest.fn().mockResolvedValue(false),
      save: jest.fn().mockResolvedValue(undefined),
    };
    mockTxConsumerAckRepo = {
      exists: jest.fn().mockResolvedValue(false),
      save: jest.fn().mockResolvedValue(undefined),
    };
    mockOutboxRepo = {
      save: jest.fn().mockResolvedValue(undefined),
      findUnpublished: jest.fn(),
      markAsPublished: jest.fn(),
    };
    mockFraudResultRepo = {
      save: jest.fn().mockResolvedValue(undefined),
      existsByPaymentId: jest.fn(),
      findByPaymentId: jest.fn(),
    };
    mockUnitOfWork = {
      start: jest.fn().mockResolvedValue(undefined),
      commit: jest.fn().mockResolvedValue(undefined),
      rollback: jest.fn().mockResolvedValue(undefined),
      getPaymentRepository: jest.fn(),
      getOutboxRepository: jest.fn().mockReturnValue(mockOutboxRepo),
      getConsumerAckRepository: jest.fn().mockReturnValue(mockTxConsumerAckRepo),
      getLedgerRepository: jest.fn(),
      getFraudResultRepository: jest.fn().mockReturnValue(mockFraudResultRepo),
    };

    useCase = new ProcessFraudUseCase(mockConsumerAckRepo, mockUnitOfWork);
  });

  const baseEvent = {
    eventId: 'evt-1',
    paymentId: 'pay-1',
    amount: 100,
    currency: 'PEN',
    country: 'PE',
  };

  it('should process event and save ack + outbox in transaction', async () => {
    await useCase.execute(baseEvent);

    expect(mockUnitOfWork.start).toHaveBeenCalled();
    expect(mockTxConsumerAckRepo.save).toHaveBeenCalledWith('evt-1', 'fraud');
    expect(mockOutboxRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        topic: 'pe.payments.fraud.completed.v1',
        aggregateId: 'pay-1',
      }),
    );
    expect(mockUnitOfWork.commit).toHaveBeenCalled();
  });

  it('should skip duplicate eventId', async () => {
    mockConsumerAckRepo.exists.mockResolvedValue(true);

    await useCase.execute(baseEvent);

    expect(mockUnitOfWork.start).not.toHaveBeenCalled();
    expect(mockTxConsumerAckRepo.save).not.toHaveBeenCalled();
  });

  it('should flag high-risk payments', async () => {
    await useCase.execute({ ...baseEvent, amount: 15000 });

    expect(mockOutboxRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          riskScore: 'high',
          approved: false,
        }),
      }),
    );
  });

  it('should flag medium-risk for high-value LATAM payments', async () => {
    await useCase.execute({ ...baseEvent, amount: 6000, country: 'PE' });

    expect(mockOutboxRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          riskScore: 'medium',
          approved: true,
        }),
      }),
    );
  });

  it('should rollback on error', async () => {
    mockTxConsumerAckRepo.save.mockRejectedValue(new Error('DB error'));

    await expect(useCase.execute(baseEvent)).rejects.toThrow('DB error');

    expect(mockUnitOfWork.rollback).toHaveBeenCalled();
    expect(mockUnitOfWork.commit).not.toHaveBeenCalled();
  });
});
