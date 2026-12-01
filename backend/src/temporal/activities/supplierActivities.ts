import { ApplicationFailure, CancelledFailure, Context } from '@temporalio/activity';
import { config } from '../../config/env';
import { logger } from '../../config/logger';
import type {
  HotelOffer,
  SupplierName,
  SupplierSearchResponse,
  SupplierSimulationOverride,
} from '../../types/hotel';

export interface SupplierActivityInput {
  city: string;
  checkIn: string;
  checkOut: string;
  searchId: string;
  simulation?: SupplierSimulationOverride;
}

export interface SupplierActivityOutput {
  supplier: SupplierName;
  hotels: HotelOffer[];
  durationMs: number;
  attempts: number;
}

export interface SupplierActivitiesDeps {
  supplierAUrl: string;
  supplierBUrl: string;
  fetchFn: typeof fetch;
  heartbeatIntervalMs?: number;
}

function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const err = error as { name?: string };
  return err.name === 'AbortError';
}

function isNonRetryableHttpStatus(status: number): boolean {
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

async function executeSupplierFetch(
  supplier: SupplierName,
  url: string,
  input: SupplierActivityInput,
  fetchFn: typeof fetch,
  heartbeatIntervalMs: number
): Promise<SupplierActivityOutput> {
  const ctx = Context.current();
  const startedAt = Date.now();
  const attempt = ctx.info.attempt;

  // Temporal only delivers server cancellation to an in-flight activity on heartbeat().
  // Sending periodic heartbeats ensures prompt abort when a CancellationScope cancels this activity.
  ctx.heartbeat({ supplier, attempt, elapsedMs: 0 });
  const heartbeatTimer = setInterval(() => {
    try {
      ctx.heartbeat({ supplier, attempt, elapsedMs: Date.now() - startedAt });
    } catch {
      // Ignore heartbeat errors if context already finalized.
    }
  }, heartbeatIntervalMs);

  try {
    const response = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        city: input.city,
        checkIn: input.checkIn,
        checkOut: input.checkOut,
        searchId: input.searchId,
        ...(input.simulation ? { simulation: input.simulation } : {}),
      }),
      signal: ctx.cancellationSignal,
    });

    if (!response.ok) {
      let errorDetail = `HTTP ${response.status}`;
      try {
        const body = (await response.json()) as { error?: string };
        if (body.error) {
          errorDetail = body.error;
        }
      } catch {
        // Fallback to HTTP status message if response body is not JSON.
      }

      if (isNonRetryableHttpStatus(response.status)) {
        throw ApplicationFailure.nonRetryable(
          `${supplier} rejected request (${response.status}): ${errorDetail}`,
          'NON_RETRYABLE_SUPPLIER_ERROR',
          { supplier, status: response.status }
        );
      }

      throw ApplicationFailure.retryable(
        `${supplier} failed (${response.status}): ${errorDetail}`,
        'SUPPLIER_HTTP_ERROR',
        { supplier, status: response.status, attempt }
      );
    }

    const data = (await response.json()) as Partial<SupplierSearchResponse>;
    if (!Array.isArray(data.hotels)) {
      throw ApplicationFailure.nonRetryable(
        `${supplier} returned malformed payload: missing hotels array`,
        'NON_RETRYABLE_SUPPLIER_ERROR',
        { supplier }
      );
    }

    const durationMs = Date.now() - startedAt;
    logger.debug('Supplier activity completed', {
      supplier,
      attempt,
      hotelCount: data.hotels.length,
      durationMs,
    });

    return {
      supplier,
      hotels: data.hotels,
      durationMs,
      attempts: attempt,
    };
  } catch (error: unknown) {
    if (ctx.cancellationSignal.aborted || isAbortError(error) || error instanceof CancelledFailure) {
      logger.info('Supplier activity cancelled', {
        supplier,
        attempt,
        elapsedMs: Date.now() - startedAt,
      });
      throw new CancelledFailure(`${supplier} fetch cancelled`);
    }

    if (error instanceof ApplicationFailure) {
      throw error;
    }

    const message = error instanceof Error ? error.message : 'Unknown network error';
    throw ApplicationFailure.retryable(
      `${supplier} network failure: ${message}`,
      'SUPPLIER_NETWORK_ERROR',
      { supplier, attempt }
    );
  } finally {
    clearInterval(heartbeatTimer);
  }
}

export function createSupplierActivities(deps: SupplierActivitiesDeps) {
  const heartbeatIntervalMs = deps.heartbeatIntervalMs ?? 250;

  return {
    async fetchSupplierARates(input: SupplierActivityInput): Promise<SupplierActivityOutput> {
      return executeSupplierFetch(
        'SupplierA',
        deps.supplierAUrl,
        input,
        deps.fetchFn,
        heartbeatIntervalMs
      );
    },

    async fetchSupplierBRates(input: SupplierActivityInput): Promise<SupplierActivityOutput> {
      return executeSupplierFetch(
        'SupplierB',
        deps.supplierBUrl,
        input,
        deps.fetchFn,
        heartbeatIntervalMs
      );
    },
  };
}

const defaultActivities = createSupplierActivities({
  supplierAUrl: config.SUPPLIER_A_URL,
  supplierBUrl: config.SUPPLIER_B_URL,
  fetchFn: globalThis.fetch,
});

export const fetchSupplierARates = defaultActivities.fetchSupplierARates;
export const fetchSupplierBRates = defaultActivities.fetchSupplierBRates;
