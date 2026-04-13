import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WalletEntity } from './domain/entities/wallet.entity';
import { DebitWalletHandler } from './application/handlers/debit-wallet.handler';
import { CreditWalletHandler } from './application/handlers/credit-wallet.handler';
import { ReverseDebitHandler } from './application/handlers/reverse-debit.handler';
import { WalletCommandsConsumer } from './infrastructure/wallet-commands.consumer';

@Module({
  imports: [TypeOrmModule.forFeature([WalletEntity])],
  providers: [
    DebitWalletHandler,
    CreditWalletHandler,
    ReverseDebitHandler,
    WalletCommandsConsumer,
  ],
})
export class WalletModule {}
