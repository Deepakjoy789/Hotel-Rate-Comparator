import request from 'supertest';
import { createApp } from '../../backend/src/app';
import type {
  HotelSearchOrchestrator,
  SearchExecutionStatus,
} from '../../backend/src/services/temporalSearchService';
import { supplierAStore, supplierBStore } from '../../backend/src/suppliers';
import type { HotelSearchInput, HotelSearchResult } from '../../backend/src/types/hotel';

function createStubOrchestrator(): jest.Mocked<HotelSearchOrchestrator> {
  const sampleResult: HotelSearchResult = {
    workflowId: 'hotel-search-stub-1',
    status: 'COMPLETED',
    city: 'Bangalore',
    checkIn: '2026-12-10',
    checkOut: '2026-12-12',
    bestHotel: { hotelId: 'supB-blr-01', name: 'ITC Gardenia Bengaluru', price: 109 },
    price: 109,
    supplier: 'SupplierB',
    message: 'Best rate found via SupplierB',
    suppliers: {
      supplierA: {
        supplier: 'SupplierA',
        status: 'success',
        hotels: [{ hotelId: 'supA-blr-01', name: 'The Leela Palace Bengaluru', price: 145 }],
        cheapestHotel: { hotelId: 'supA-blr-01', name: 'The Leela Palace Bengaluru', price: 145 },
        durationMs: 25,
      },
      supplierB: {
        supplier: 'SupplierB',
        status: 'success',
        hotels: [{ hotelId: 'supB-blr-01', name: 'ITC Gardenia Bengaluru', price: 109 }],
        cheapestHotel: { hotelId: 'supB-blr-01', name: 'ITC Gardenia Bengaluru', price: 109 },
        durationMs: 22,
      },
    },
    totalDurationMs: 35,
  };

  const sampleStatus: SearchExecutionStatus = {
    workflowId: 'hotel-search-stub-1',
    status: 'COMPLETED',
    result: sampleResult,
    message: sampleResult.message,
  };

  return {
    searchAndWait: jest.fn(async (_input: HotelSearchInput, options?: { workflowId?: string }) => ({
      ...sampleResult,
      workflowId: options?.workflowId ?? sampleResult.workflowId,
    })),
    startSearch: jest.fn(async (_input: HotelSearchInput, options?: { workflowId?: string }) => ({
      workflowId: options?.workflowId ?? 'hotel-search-stub-1',
      status: 'RUNNING' as const,
    })),
    getSearchStatus: jest.fn(async (_workflowId: string) => sampleStatus),
    cancelSearch: jest.fn(async (workflowId: string) => ({
      workflowId,
      status: 'CANCELLED' as const,
      message: 'Cancellation request sent to workflow',
    })),
    close: jest.fn(async () => undefined),
  };
}

describe('Backend REST API integration tests', () => {
  beforeEach(() => {
    supplierAStore.reset();
    supplierBStore.reset();
  });

  test('GET /api/health returns service status', async () => {
    const orchestrator = createStubOrchestrator();
    const { app } = createApp({ orchestrator });

    const res = await request(app).get('/api/health').expect(200);
    expect(res.body.status).toBe('ok');
  });

  test('POST /api/search-hotels validates request payload cleanly without stack trace', async () => {
    const orchestrator = createStubOrchestrator();
    const { app } = createApp({ orchestrator });

    const res = await request(app)
      .post('/api/search-hotels')
      .send({ city: '', checkIn: '2026-12-12', checkOut: '2026-12-10' })
      .expect(400);

    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(JSON.stringify(res.body)).not.toContain('at ');

    const impossibleDate = await request(app)
      .post('/api/search-hotels')
      .send({ city: 'Bangalore', checkIn: '2026-02-31', checkOut: '2026-03-02' })
      .expect(400);
    expect(impossibleDate.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('POST /api/search-hotels returns structured comparison response', async () => {
    const orchestrator = createStubOrchestrator();
    const { app } = createApp({ orchestrator });

    const res = await request(app)
      .post('/api/search-hotels')
      .send({ city: 'Bangalore', checkIn: '2026-12-10', checkOut: '2026-12-12' })
      .expect(200);

    expect(res.body.status).toBe('COMPLETED');
    expect(res.body.bestHotel.name).toBe('ITC Gardenia Bengaluru');
    expect(res.body.price).toBe(109);
    expect(res.body.supplier).toBe('SupplierB');
    expect(typeof res.body.workflowId).toBe('string');
  });

  test('start, status, and cancel endpoints work together', async () => {
    const orchestrator = createStubOrchestrator();
    const { app } = createApp({ orchestrator });

    const started = await request(app)
      .post('/api/search-hotels/start')
      .send({
        city: 'Bangalore',
        checkIn: '2026-12-10',
        checkOut: '2026-12-12',
        workflowId: 'wf-custom-123',
      })
      .expect(202);
    expect(started.body).toEqual({ workflowId: 'wf-custom-123', status: 'RUNNING' });

    const status = await request(app).get('/api/search-hotels/wf-custom-123').expect(200);
    expect(status.body.status).toBe('COMPLETED');

    const cancelled = await request(app)
      .post('/api/search-hotels/wf-custom-123/cancel')
      .expect(200);
    expect(cancelled.body.status).toBe('CANCELLED');
    expect(orchestrator.cancelSearch).toHaveBeenCalledWith('wf-custom-123');
  });

  test('POST /api/simulation and /api/simulation/reset update both suppliers', async () => {
    const orchestrator = createStubOrchestrator();
    const { app } = createApp({ orchestrator });

    const updated = await request(app)
      .post('/api/simulation')
      .send({
        supplierA: { mode: 'flaky', delayMs: 0, failCountBeforeSuccess: 2 },
        supplierB: { mode: 'timeout', delayMs: 7000, failCountBeforeSuccess: 2 },
      })
      .expect(200);

    expect(updated.body.supplierA.mode).toBe('flaky');
    expect(updated.body.supplierB.mode).toBe('timeout');

    const reset = await request(app).post('/api/simulation/reset').expect(200);
    expect(reset.body.supplierA.mode).toBe('normal');
    expect(reset.body.supplierB.mode).toBe('normal');
  });
});
