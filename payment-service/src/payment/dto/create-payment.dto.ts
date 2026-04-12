import { IsNotEmpty, IsNumber, IsString, Length, Min } from 'class-validator';

export class CreatePaymentDto {
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @IsString()
  @Length(3, 3)
  currency!: string;

  @IsString()
  @Length(2, 2)
  sourceCountry!: string;

  @IsString()
  @Length(2, 2)
  destinationCountry!: string;

  @IsString()
  @IsNotEmpty()
  senderId!: string;

  @IsString()
  @IsNotEmpty()
  receiverId!: string;
}
