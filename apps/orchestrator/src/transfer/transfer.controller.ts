import { Body, Controller, Post, HttpCode, HttpStatus } from '@nestjs/common';
import { TransferService } from './transfer.service';
import { CreateTransferDto } from './transfer.dto';

@Controller('transfers')
export class TransferController {
  constructor(private readonly transferService: TransferService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async create(@Body() dto: CreateTransferDto): Promise<{ sagaId: string }> {
    return this.transferService.initiate(dto);
  }
}
