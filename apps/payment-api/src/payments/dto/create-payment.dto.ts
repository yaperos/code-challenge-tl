import { IsInt, IsPositive, IsString, Length, MaxLength } from 'class-validator';

export class CreatePaymentDto {
  @IsString()
  @Length(2, 2)
  countryCode: string;

  @IsInt()
  @IsPositive()
  amountMinor: number;

  @IsString()
  @Length(3, 3)
  currency: string;
}