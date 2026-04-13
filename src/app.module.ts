import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { KafkaModule } from './kafka/kafka.module';
import { CommonModule } from './common/common.module';
import { TransferOrchestratorModule } from './transfer-orchestrator/transfer-orchestrator.module';
import { WalletModule } from './wallet/wallet.module';
import { FxModule } from './fx/fx.module';
import { ReceiptModule } from './receipt/receipt.module';
import { ReadModelModule } from './read-model/read-model.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        url: config.getOrThrow<string>('DATABASE_URL'),
        autoLoadEntities: true,
        synchronize: false,
        logging: config.get('NODE_ENV') !== 'production' ? ['error'] : ['error'],
        extra: { max: 20 },
      }),
    }),

    // Infraestructura global
    KafkaModule,
    CommonModule,

    // Bounded contexts
    TransferOrchestratorModule,
    WalletModule,
    FxModule,
    ReceiptModule,
    ReadModelModule,
  ],
})
export class AppModule {}
