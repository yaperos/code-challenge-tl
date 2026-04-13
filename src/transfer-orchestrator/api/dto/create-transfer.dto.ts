import { IsString, IsNotEmpty, IsNumberString, Length, Matches } from 'class-validator';

export class CreateTransferDto {
  @IsString()
  @IsNotEmpty()
  sourceWalletId!: string;

  @IsString()
  @IsNotEmpty()
  destinationWalletId!: string;

  @IsNumberString()
  @IsNotEmpty()
  amountCents!: string;

  @IsString()
  @Length(3, 3)
  sourceCurrency!: string;

  @IsString()
  @Length(3, 3)
  destinationCurrency!: string;

  @IsString()
  @Length(2, 2)
  sourceCountry!: string;

  @IsString()
  @Length(2, 2)
  destinationCountry!: string;
}
