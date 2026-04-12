import {
  Controller,
  Post,
  Body,
  Get,
  Param,
  HttpCode,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import { PaymentService } from './payment.service.js';
import { CreatePaymentDto } from './dto/create-payment.dto.js';

@Controller('payments')
export class PaymentController {
  constructor(private readonly paymentService: PaymentService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() dto: CreatePaymentDto) {
    const payment = await this.paymentService.createPayment(dto);
    return {
      id: payment.id,
      status: payment.status,
      createdAt: payment.createdAt,
    };
  }


  @Get(':id')
  async findOne(@Param('id') id: string) {
    const payment = await this.paymentService.findById(id);

    if (!payment) {
      throw new NotFoundException(`Payment ${id} not found`);
    }

    return {
      id: payment.id,
      amount: payment.amount,
      currency: payment.currency,
      sourceCountry: payment.sourceCountry,
      destinationCountry: payment.destinationCountry,
      status: payment.status,
      consumerAcks: {
        fraud: payment.fraudAck,
        ledger: payment.ledgerAck,
      },
      createdAt: payment.createdAt,
      updatedAt: payment.updatedAt,
      _consistency: {
        model: 'eventual',
        note: 'Status reflects the last known state. There may be a delay between event processing and status update.',
        lastUpdated: payment.updatedAt,
      },
    };
  }
}
