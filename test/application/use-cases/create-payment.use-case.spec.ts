import { CreatePaymentUseCase } from '../../../src/application/use-cases/create-payment.use-case';
import { UnitOfWork } from '../../../src/domain/ports/unit-of-work.port';
import { PaymentRepositoryPort } from '../../../src/domain/ports/payment.repository.port';
import { OutboxRepositoryPort } from '../../../src/domain/ports/outbox.repository.port';
import { InvalidCurrencyError, InvalidAmountError } from '../../../src/domain/errors/domain.errors';

describe('CreatePaymentUseCase', () => {
  let useCase: CreatePaymentUseCase;
  let mockPaymentRepo: jest.Mocked<PaymentRepositoryPort>;
  let mockOutboxRepo: jest.Mocked<OutboxRepositoryPort>;
  let mockUnitOfWork: jest.Mocked<UnitOfWork>;

  beforeEach(() => {
    mockPaymentRepo = {
      save: jest.fn().mockResolvedValue(undefined),
      findById: jest.fn(),
      updateStatus: jest.fn(),
    };
    mockOutboxRepo = {
      save: jest.fn().mockResolvedValue(undefined),
      findUnpublished: jest.fn(),
      markAsPublished: jest.fn(),
    };
    mockUnitOfWork = {
      start: jest.fn().mockResolvedValue(undefined),
      commit: jest.fn().mockResolvedValue(undefined),
      rollback: jest.fn().mockResolvedValue(undefined),
      getPaymentRepository: jest.fn().mockReturnValue(mockPaymentRepo),
      getOutboxRepository: jest.fn().mockReturnValue(mockOutboxRepo),
      getConsumerAckRepository: jest.fn(),
      getLedgerRepository: jest.fn(),
      getFraudResultRepository: jest.fn(),
    };

    useCase = new CreatePaymentUseCase(mockUnitOfWork);
  });

  it('should save payment and outbox event in single transaction', async () => {
    const result = await useCase.execute({
      amount: 100.5,
      currency: 'PEN',
      country: 'PE',
    });

    expect(result.paymentId).toBeDefined();
    expect(result.status).toBe('pending');
    expect(mockUnitOfWork.start).toHaveBeenCalled();
    expect(mockPaymentRepo.save).toHaveBeenCalled();
    expect(mockOutboxRepo.save).toHaveBeenCalled();
    expect(mockUnitOfWork.commit).toHaveBeenCalled();
  });

  it('should rollback if payment save fails', async () => {
    mockPaymentRepo.save.mockRejectedValue(new Error('DB error'));

    await expect(
      useCase.execute({ amount: 100, currency: 'PEN', country: 'PE' }),
    ).rejects.toThrow('DB error');

    expect(mockUnitOfWork.rollback).toHaveBeenCalled();
    expect(mockUnitOfWork.commit).not.toHaveBeenCalled();
  });

  it('should rollback if outbox save fails', async () => {
    mockOutboxRepo.save.mockRejectedValue(new Error('Outbox error'));

    await expect(
      useCase.execute({ amount: 100, currency: 'PEN', country: 'PE' }),
    ).rejects.toThrow('Outbox error');

    expect(mockUnitOfWork.rollback).toHaveBeenCalled();
  });

  it('should reject invalid currency', async () => {
    await expect(
      useCase.execute({ amount: 100, currency: 'INVALID', country: 'PE' }),
    ).rejects.toThrow(InvalidCurrencyError);
  });

  it('should reject zero amount', async () => {
    await expect(
      useCase.execute({ amount: 0, currency: 'PEN', country: 'PE' }),
    ).rejects.toThrow(InvalidAmountError);
  });
});
