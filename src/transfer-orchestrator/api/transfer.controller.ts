import {
  Controller, Post, Get, Body, Param, Headers,
  HttpCode, HttpStatus, BadRequestException, NotFoundException,
} from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import { TransferOrchestratorService } from '../application/services/transfer-orchestrator.service';
import { CreateTransferDto } from './dto/create-transfer.dto';
import { ReadModelQueryService } from '../../read-model/application/read-model-query.service';

@Controller('transfers')
export class TransferController {
  constructor(
    private readonly orchestratorService: TransferOrchestratorService,
    private readonly queryService: ReadModelQueryService,
  ) {}

  /**
   * POST /transfers
   * Responde 202 Accepted con transferId inmediatamente.
   * La saga se ejecuta de forma asíncrona.
   */
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async createTransfer(
    @Body() dto: CreateTransferDto,
    @Headers('x-idempotency-key') idempotencyKey: string,
    @Headers('x-correlation-id') correlationId: string,
    @Headers('x-user-id') requestedBy: string,
  ) {
    if (!idempotencyKey) {
      throw new BadRequestException('Header x-idempotency-key is required');
    }

    const result = await this.orchestratorService.initiateTransfer({
      ...dto,
      idempotencyKey,
      correlationId: correlationId || uuidv4(),
      requestedBy: requestedBy || 'anonymous',
    });

    return {
      transferId: result.transferId,
      status: result.status,
      _links: { self: `/transfers/${result.transferId}` },
    };
  }

  /**
   * GET /transfers/:transferId
   * Lee del READ MODEL (CQRS read side) — nunca del write side.
   * Responde en < 5ms desde Redis, < 200ms desde PostgreSQL.
   */
  @Get(':transferId')
  async getTransfer(@Param('transferId') transferId: string) {
    const readModel = await this.queryService.findById(transferId);
    if (!readModel) {
      throw new NotFoundException(`Transfer ${transferId} not found`);
    }
    return readModel;
  }

  /**
   * GET /wallets/:walletId/balance
   * Utilidad de testing: ver balance actual de una wallet.
   */
  @Get('/wallets/:walletId/balance')
  async getWalletBalance(@Param('walletId') walletId: string) {
    return this.queryService.getWalletBalance(walletId);
  }
}
