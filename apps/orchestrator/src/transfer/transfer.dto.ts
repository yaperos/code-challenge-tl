import { IsUUID, IsNumber, IsPositive, IsString, Length, NotEquals } from 'class-validator';

export class CreateTransferDto {
  @IsUUID()
  debitWalletId!: string;

  @IsUUID()
  @NotEquals(undefined) // validado más adelante — wallets distintos es regla de negocio
  creditWalletId!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount!: number; // decimal del cliente (ej: 10.50) — se convierte a centavos en el service

  @IsString()
  @Length(3, 3)
  currency!: string; // ISO 4217
}
