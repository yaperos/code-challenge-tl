import { Controller, Get, Param } from '@nestjs/common';
import { TransferQueryService } from './transfer-query.service';
import { TransferQueryResult } from './transfer-query.service';

@Controller('transfers')
export class TransferQueryController {
  constructor(private readonly queryService: TransferQueryService) {}

  @Get(':sagaId')
  async findOne(@Param('sagaId') sagaId: string): Promise<TransferQueryResult> {
    return this.queryService.findBySagaId(sagaId);
  }
}
