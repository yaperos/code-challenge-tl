import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { WalletEntity } from './wallet.entity';

@Injectable()
export class WalletRepository {
  constructor(
    @InjectRepository(WalletEntity)
    private readonly repo: Repository<WalletEntity>,
  ) {}

  // SELECT FOR UPDATE dentro de una transacción — bloquea la fila hasta el commit.
  // Garantiza que dos débitos simultáneos sobre el mismo walletId no lean el mismo balance.
  async findByIdForUpdate(
    walletId: string,
    manager: EntityManager,
  ): Promise<WalletEntity | null> {
    return manager
      .getRepository(WalletEntity)
      .createQueryBuilder('wallet')
      .setLock('pessimistic_write')
      .where('wallet.id = :walletId', { walletId })
      .getOne();
  }

  async findById(walletId: string): Promise<WalletEntity | null> {
    return this.repo.findOneBy({ id: walletId });
  }

  async saveWithManager(
    wallet: WalletEntity,
    manager: EntityManager,
  ): Promise<WalletEntity> {
    return manager.save(WalletEntity, wallet);
  }
}
