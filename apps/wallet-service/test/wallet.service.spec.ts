import { Test, TestingModule } from '@nestjs/testing';
import { WalletService } from '../src/wallet/wallet.service';
import { WalletRepository } from '../src/wallet/wallet.repository';
import { WalletEntity } from '../src/wallet/wallet.entity';
import { WalletOperationEntity } from '../src/wallet/wallet-operation.entity';
import { DataSource, EntityManager } from 'typeorm';

const buildWallet = (balance: string): WalletEntity => {
  const w = new WalletEntity();
  w.id = 'wallet-001';
  w.balance = balance;
  w.currency = 'PEN';
  w.version = 1;
  return w;
};

const buildManager = (_wallet: WalletEntity | null, existingOp: WalletOperationEntity | null = null) => ({
  findOneBy: jest.fn().mockResolvedValue(existingOp),
  save: jest.fn().mockResolvedValue(undefined),
  getRepository: jest.fn(),
});

const buildDataSource = (wallet: WalletEntity | null, existingOp: WalletOperationEntity | null = null) => {
  const manager = buildManager(wallet, existingOp);
  return {
    transaction: jest.fn().mockImplementation((cb: (m: EntityManager) => Promise<unknown>) =>
      cb(manager as unknown as EntityManager),
    ),
    _manager: manager,
  };
};

const buildWalletRepo = (wallet: WalletEntity | null) => ({
  findByIdForUpdate: jest.fn().mockResolvedValue(wallet),
  saveWithManager: jest.fn().mockResolvedValue(undefined),
  findById: jest.fn(),
});

describe('WalletService', () => {
  let service: WalletService;
  let walletRepo: ReturnType<typeof buildWalletRepo>;
  let dataSource: ReturnType<typeof buildDataSource>;

  const setupModule = async (wallet: WalletEntity | null, existingOp: WalletOperationEntity | null = null) => {
    walletRepo = buildWalletRepo(wallet);
    dataSource = buildDataSource(wallet, existingOp);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WalletService,
        { provide: WalletRepository, useValue: walletRepo },
        { provide: DataSource, useValue: dataSource },
      ],
    }).compile();

    service = module.get(WalletService);
  };

  describe('debit', () => {
    it('descuenta el monto del balance', async () => {
      await setupModule(buildWallet('10000'));

      await service.debit({ sagaId: 'saga-001', walletId: 'wallet-001', amount: 3000n });

      expect(walletRepo.saveWithManager).toHaveBeenCalledWith(
        expect.objectContaining({ balance: '7000' }),
        expect.anything(),
      );
    });

    it('lanza INSUFFICIENT_FUNDS si el monto supera el balance', async () => {
      await setupModule(buildWallet('1000'));

      await expect(
        service.debit({ sagaId: 'saga-001', walletId: 'wallet-001', amount: 5000n }),
      ).rejects.toThrow('INSUFFICIENT_FUNDS');
    });

    it('nunca permite balance negativo', async () => {
      await setupModule(buildWallet('0'));

      await expect(
        service.debit({ sagaId: 'saga-001', walletId: 'wallet-001', amount: 1n }),
      ).rejects.toThrow('INSUFFICIENT_FUNDS');
    });

    it('es idempotente — no modifica el balance si la operación ya fue procesada', async () => {
      const existingOp = new WalletOperationEntity();
      existingOp.idempotencyKey = 'saga-001::debit';
      await setupModule(buildWallet('10000'), existingOp);

      await service.debit({ sagaId: 'saga-001', walletId: 'wallet-001', amount: 3000n });

      expect(walletRepo.saveWithManager).not.toHaveBeenCalled();
    });

    it('lanza error si el wallet no existe', async () => {
      await setupModule(null);

      await expect(
        service.debit({ sagaId: 'saga-001', walletId: 'inexistente', amount: 100n }),
      ).rejects.toThrow('Wallet inexistente not found');
    });
  });

  describe('credit', () => {
    it('suma el monto al balance', async () => {
      await setupModule(buildWallet('5000'));

      await service.credit({ sagaId: 'saga-001', walletId: 'wallet-001', amount: 2000n });

      expect(walletRepo.saveWithManager).toHaveBeenCalledWith(
        expect.objectContaining({ balance: '7000' }),
        expect.anything(),
      );
    });

    it('es idempotente', async () => {
      const existingOp = new WalletOperationEntity();
      existingOp.idempotencyKey = 'saga-001::credit';
      await setupModule(buildWallet('5000'), existingOp);

      await service.credit({ sagaId: 'saga-001', walletId: 'wallet-001', amount: 2000n });

      expect(walletRepo.saveWithManager).not.toHaveBeenCalled();
    });
  });

  describe('reverseDebit', () => {
    it('restaura el balance correctamente', async () => {
      await setupModule(buildWallet('7000'));

      await service.reverseDebit({ sagaId: 'saga-001', walletId: 'wallet-001', amount: 3000n });

      expect(walletRepo.saveWithManager).toHaveBeenCalledWith(
        expect.objectContaining({ balance: '10000' }),
        expect.anything(),
      );
    });

    it('es idempotente', async () => {
      const existingOp = new WalletOperationEntity();
      existingOp.idempotencyKey = 'saga-001::reverse-debit';
      await setupModule(buildWallet('7000'), existingOp);

      await service.reverseDebit({ sagaId: 'saga-001', walletId: 'wallet-001', amount: 3000n });

      expect(walletRepo.saveWithManager).not.toHaveBeenCalled();
    });
  });
});
