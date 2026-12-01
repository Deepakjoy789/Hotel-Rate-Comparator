import { ApplicationFailure, CancelledFailure } from '@temporalio/activity';
import { MockActivityEnvironment } from '@temporalio/testing';
import { createSupplierActivities } from '../../backend/src/temporal/activities/supplierActivities';

describe('supplierActivities unit tests', () => {
  const input = {
    city: 'Bangalore',
    checkIn: '2026-12-10',
    checkOut: '2026-12-12',
    searchId: 'unit-search-1',
  };

  test('returns parsed hotels on HTTP 200', async () => {
    const mockFetch: typeof fetch = jest.fn(async () => {
      return new Response(
        JSON.stringify({
          supplier: 'SupplierA',
          hotels: [{ hotelId: 'h1', name: 'Test Hotel', price: 120 }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const activities = createSupplierActivities({
      supplierAUrl: 'http://mock/supplierA/hotels',
      supplierBUrl: 'http://mock/supplierB/hotels',
      fetchFn: mockFetch,
    });

    const env = new MockActivityEnvironment();
    const res = await env.run(activities.fetchSupplierARates, input);

    expect(res.supplier).toBe('SupplierA');
    expect(res.hotels).toHaveLength(1);
    expect(res.hotels[0].price).toBe(120);
  });

  test('throws retryable ApplicationFailure on HTTP 500', async () => {
    const mockFetch: typeof fetch = jest.fn(async () => {
      return new Response(JSON.stringify({ error: 'Upstream failure' }), { status: 500 });
    });

    const activities = createSupplierActivities({
      supplierAUrl: 'http://mock/supplierA/hotels',
      supplierBUrl: 'http://mock/supplierB/hotels',
      fetchFn: mockFetch,
    });

    const env = new MockActivityEnvironment();
    let capturedError: unknown;
    try {
      await env.run(activities.fetchSupplierBRates, input);
    } catch (error) {
      capturedError = error;
    }

    expect(capturedError).toBeInstanceOf(ApplicationFailure);
    const appErr = capturedError as ApplicationFailure;
    expect(appErr.nonRetryable).toBe(false);
    expect(appErr.type).toBe('SUPPLIER_HTTP_ERROR');
  });

  test('throws non-retryable ApplicationFailure on HTTP 400', async () => {
    const mockFetch: typeof fetch = jest.fn(async () => {
      return new Response(JSON.stringify({ error: 'Invalid city' }), { status: 400 });
    });

    const activities = createSupplierActivities({
      supplierAUrl: 'http://mock/supplierA/hotels',
      supplierBUrl: 'http://mock/supplierB/hotels',
      fetchFn: mockFetch,
    });

    const env = new MockActivityEnvironment();
    let capturedError: unknown;
    try {
      await env.run(activities.fetchSupplierARates, input);
    } catch (error) {
      capturedError = error;
    }

    expect(capturedError).toBeInstanceOf(ApplicationFailure);
    const appErr = capturedError as ApplicationFailure;
    expect(appErr.nonRetryable).toBe(true);
    expect(appErr.type).toBe('NON_RETRYABLE_SUPPLIER_ERROR');
  });

  test('aborts fetch and throws CancelledFailure when Temporal cancels activity', async () => {
    const mockFetch: typeof fetch = jest.fn((_url, init) => {
      return new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        const rejectAbort = () => {
          const abortErr = new Error('Aborted');
          abortErr.name = 'AbortError';
          reject(abortErr);
        };
        if (signal?.aborted) {
          rejectAbort();
          return;
        }
        signal?.addEventListener('abort', rejectAbort);
      });
    });

    const activities = createSupplierActivities({
      supplierAUrl: 'http://mock/supplierA/hotels',
      supplierBUrl: 'http://mock/supplierB/hotels',
      fetchFn: mockFetch,
      heartbeatIntervalMs: 50,
    });

    const env = new MockActivityEnvironment();
    const runPromise = env.run(activities.fetchSupplierARates, input);

    setTimeout(() => {
      env.cancel();
    }, 80);

    await expect(runPromise).rejects.toThrow(CancelledFailure);
  });
});
