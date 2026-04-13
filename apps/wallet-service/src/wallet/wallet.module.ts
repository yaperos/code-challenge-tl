import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WalletEntity } from './wallet.entity';
import { WalletOperationEntity } from './wallet-operation.entity';
import { WalletRepository } from './wallet.repository';
import { WalletService } from './wallet.service';

@Module({
  imports: [TypeOrmModule.forFeature([WalletEntity, WalletOperationEntity])],
  providers: [WalletRepository, WalletService],
  exports: [WalletService],
})
export class WalletModule {}
