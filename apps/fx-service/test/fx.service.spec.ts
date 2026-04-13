import { Test, TestingModule } from '@nestjs/testing';
import { FxService } from '../src/fx/fx.service';
import { FxRateProvider, FxTimeoutError } from '../src/fx/fx-rate.provider';

const mockFxRateProvider = () => ({
  getRate: jest.fn(),
});

describe('FxService', () => {
  let service: FxService;
  let provider: ReturnType<typeof mockFxRateProvider>;

  beforeEach(async () => {
    provider = mockFxRateProvider();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FxService,
        { provide: FxRateProvider, useValue: provider },
      ],
    }).compile();

    service = module.get(FxService);
  });

  it('retorna settled con la tasa cuando el proveedor responde', async () => {
    provider.getRate.mockResolvedValue({ rate: 3.72, settled: true });

    const result = await service.settle('saga-001', 'PEN', 'USD');

    expect(result.status).toBe('settled');
    if (result.status === 'settled') {
      expect(result.rate).toBe(3.72);
    }
  });

  it('retorna ambiguous cuando el proveedor hace timeout', async () => {
    provider.getRate.mockRejectedValue(new FxTimeoutError(5000));

    const result = await service.settle('saga-001', 'PEN', 'USD');

    expect(result.status).toBe('ambiguous');
    if (result.status === 'ambiguous') {
      expect(result.timeoutMs).toBe(5000);
    }
  });

  it('retorna failed cuando el proveedor lanza un error genérico', async () => {
    provider.getRate.mockRejectedValue(new Error('FX API responded with status 503'));

    const result = await service.settle('saga-001', 'PEN', 'USD');

    expect(result.status).toBe('failed');
    if (result.status === 'failed') {
      expect(result.reason).toContain('503');
    }
  });

  it('es idempotente — no llama al proveedor dos veces para el mismo sagaId', async () => {
    provider.getRate.mockResolvedValue({ rate: 3.72, settled: true });

    await service.settle('saga-002', 'PEN', 'USD');
    await service.settle('saga-002', 'PEN', 'USD');

    expect(provider.getRate).toHaveBeenCalledTimes(1);
  });

  it('llama al proveedor para sagaIds distintos', async () => {
    provider.getRate.mockResolvedValue({ rate: 3.72, settled: true });

    await service.settle('saga-003', 'PEN', 'USD');
    await service.settle('saga-004', 'PEN', 'USD');

    expect(provider.getRate).toHaveBeenCalledTimes(2);
  });
});
