import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  HttpCode,
  HttpStatus,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { CreatePaymentUseCase } from '../../../application/use-cases/create-payment.use-case';
import { GetPaymentStatusUseCase } from '../../../application/use-cases/get-payment-status.use-case';
import { CreatePaymentDto } from '../dto/create-payment.dto';

@Controller('payments')
export class PaymentController {
  constructor(
    private readonly createPaymentUseCase: CreatePaymentUseCase,
    private readonly getPaymentStatusUseCase: GetPaymentStatusUseCase,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UsePipes(new ValidationPipe({ whitelist: true }))
  async createPayment(@Body() dto: CreatePaymentDto) {
    return this.createPaymentUseCase.execute({
      amount: dto.amount,
      currency: dto.currency,
      country: dto.country,
    });
  }

  @Get(':id/status')
  async getPaymentStatus(@Param('id') id: string) {
    return this.getPaymentStatusUseCase.execute(id);
  }
}
