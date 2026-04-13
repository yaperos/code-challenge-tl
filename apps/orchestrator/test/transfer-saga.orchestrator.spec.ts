import { Test, TestingModule } from '@nestjs/testing';
import { of } from 'rxjs';
import { TransferSagaOrchestrator } from '../src/saga/transfer-saga.orchestrator';
import { TransferSagaRepository } from '../src/saga/transfer-saga.repository';
import { TransferSagaEntity } from '../src/saga/transfer-saga.entity';
import { SagaState } from '../src/saga/transfer-saga.states';

const mockRepo = () => ({
  save: jest.fn(),
  findById: jest.fn(),
  transitionState: jest.fn(),
});

// emit() debe retornar un Observable para que firstValueFrom() pueda suscribirse
const mockKafka = () => ({
  emit: jest.fn().mockReturnValue(of(null)),
  connect: jest.fn().mockResolvedValue(undefined),
});

const buildSaga = (state: SagaState, version = 1): TransferSagaEntity => {
  const saga = new TransferSagaEntity();
  saga.id = 'saga-001';
  saga.idempotencyKey = 'saga-001::init';
  saga.state = state;
  saga.debitWalletId = 'wallet-debit';
  saga.creditWalletId = 'wallet-credit';
  saga.amount = '10000';
  saga.currency = 'PEN';
  saga.fxRate = null;
  saga.failureReason = null;
  saga.version = version;
  return saga;
};

describe('TransferSagaOrchestrator', () => {
  let orchestrator: TransferSagaOrchestrator;
  let repo: ReturnType<typeof mockRepo>;
  let kafka: ReturnType<typeof mockKafka>;

  beforeEach(async () => {
    repo = mockRepo();
    kafka = mockKafka();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TransferSagaOrchestrator,
        { provide: TransferSagaRepository, useValue: repo },
        { provide: 'KAFKA_CLIENT', useValue: kafka },
      ],
    }).compile();

    orchestrator = module.get(TransferSagaOrchestrator);
  });

  describe('start', () => {
    it('persiste la saga y emite DebitWallet', async () => {
      const saga = buildSaga(SagaState.PENDING);
      repo.save.mockResolvedValue(saga);

      await orchestrator.start(saga);

      expect(repo.save).toHaveBeenCalledWith(saga);
      expect(kafka.emit).toHaveBeenCalledWith(
        'wallet.debit.cmd',
        expect.objectContaining({ sagaId: saga.id, walletId: saga.debitWalletId }),
      );
    });
  });

  describe('onDebitSucceeded', () => {
    it('transiciona a DEBITED y emite CreditWallet', async () => {
      const saga = buildSaga(SagaState.PENDING);
      repo.findById.mockResolvedValue(saga);
      repo.transitionState.mockResolvedValue(true);

      await orchestrator.onDebitSucceeded({ sagaId: saga.id, walletId: saga.debitWalletId, amount: '10000', balanceAfter: '0' });

      expect(repo.transitionState).toHaveBeenCalledWith(
        saga.id, SagaState.PENDING, SagaState.DEBITED, saga.version,
      );
      expect(kafka.emit).toHaveBeenCalledWith(
        'wallet.credit.cmd',
        expect.objectContaining({ sagaId: saga.id }),
      );
    });

    it('no emite CreditWallet si la transición falla (evento duplicado)', async () => {
      const saga = buildSaga(SagaState.PENDING);
      repo.findById.mockResolvedValue(saga);
      repo.transitionState.mockResolvedValue(false); // otro proceso ganó la carrera

      await orchestrator.onDebitSucceeded({ sagaId: saga.id, walletId: saga.debitWalletId, amount: '10000', balanceAfter: '0' });

      expect(kafka.emit).not.toHaveBeenCalled();
    });
  });

  describe('onDebitFailed', () => {
    it('transiciona a FAILED sin emitir comandos de compensación', async () => {
      const saga = buildSaga(SagaState.PENDING);
      repo.findById.mockResolvedValue(saga);
      repo.transitionState.mockResolvedValue(true);

      await orchestrator.onDebitFailed({ sagaId: saga.id, walletId: saga.debitWalletId, reason: 'INSUFFICIENT_FUNDS' });

      expect(repo.transitionState).toHaveBeenCalledWith(
        saga.id, SagaState.PENDING, SagaState.FAILED, saga.version,
        { failureReason: 'INSUFFICIENT_FUNDS' },
      );
      // Solo emite transfer.updated — no reverse-debit ni ningún otro comando
      expect(kafka.emit).not.toHaveBeenCalledWith('wallet.reverse-debit.cmd', expect.anything());
      expect(kafka.emit).toHaveBeenCalledWith('transfer.updated', expect.objectContaining({ sagaId: saga.id }));
    });
  });

  describe('onCreditFailed', () => {
    it('transiciona a COMPENSATING y emite ReverseDebit', async () => {
      const saga = buildSaga(SagaState.DEBITED);
      repo.findById.mockResolvedValue(saga);
      repo.transitionState.mockResolvedValue(true);

      await orchestrator.onCreditFailed({ sagaId: saga.id, walletId: saga.creditWalletId, reason: 'WALLET_LOCKED' });

      expect(repo.transitionState).toHaveBeenCalledWith(
        saga.id, SagaState.DEBITED, SagaState.COMPENSATING, saga.version,
        { failureReason: 'WALLET_LOCKED' },
      );
      expect(kafka.emit).toHaveBeenCalledWith(
        'wallet.reverse-debit.cmd',
        expect.objectContaining({ sagaId: saga.id, reason: 'WALLET_LOCKED' }),
      );
      expect(kafka.emit).toHaveBeenCalledWith('transfer.updated', expect.objectContaining({ sagaId: saga.id }));
    });
  });

  describe('onFxAmbiguous', () => {
    it('transiciona a AMBIGUOUS sin emitir compensación', async () => {
      const saga = buildSaga(SagaState.CREDITED);
      repo.findById.mockResolvedValue(saga);
      repo.transitionState.mockResolvedValue(true);

      await orchestrator.onFxAmbiguous({ sagaId: saga.id, timeoutMs: 5000, attemptedAt: '2026-04-11T00:00:00Z' });

      expect(repo.transitionState).toHaveBeenCalledWith(
        saga.id, SagaState.CREDITED, SagaState.AMBIGUOUS, saga.version,
        { failureReason: 'FX timeout after 5000ms' },
      );
      // No se emite reverse-debit — el estado ambiguo requiere reconciliación manual
      expect(kafka.emit).not.toHaveBeenCalledWith('wallet.reverse-debit.cmd', expect.anything());
      expect(kafka.emit).toHaveBeenCalledWith('transfer.updated', expect.objectContaining({ sagaId: saga.id }));
    });
  });

  describe('onReceiptEmitted', () => {
    it('transiciona a COMPLETED', async () => {
      const saga = buildSaga(SagaState.FX_SETTLED);
      repo.findById.mockResolvedValue(saga);
      repo.transitionState.mockResolvedValue(true);

      await orchestrator.onReceiptEmitted({ sagaId: saga.id, receiptId: 'receipt-001', emittedAt: '2026-04-11T00:00:00Z' });

      expect(repo.transitionState).toHaveBeenCalledWith(
        saga.id, SagaState.FX_SETTLED, SagaState.COMPLETED, saga.version,
      );
    });
  });

  describe('saga no encontrada', () => {
    it('no lanza error si la saga no existe — evento out-of-order ignorado', async () => {
      repo.findById.mockResolvedValue(null);

      await expect(
        orchestrator.onDebitSucceeded({ sagaId: 'inexistente', walletId: 'w1', amount: '100', balanceAfter: '0' }),
      ).resolves.not.toThrow();
    });
  });
});
