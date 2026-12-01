import {
  ActivityCancellationType,
  CancellationScope,
  condition,
  defineQuery,
  isCancellation,
  proxyActivities,
  setHandler,
  sleep,
  workflowInfo,
} from '@temporalio/workflow';
import { buildHotelSearchResult, findCheapestOffer } from '../../services/rateComparison';
import type {
  HotelSearchInput,
  HotelSearchResult,
  SupplierName,
  SupplierOutcome,
  WorkflowProgress,
} from '../../types/hotel';
import type * as activities from '../activities/supplierActivities';

export const getSearchProgressQuery = defineQuery<WorkflowProgress>('getSearchProgress');

/**
 * Activity configuration rationale:
 * - startToCloseTimeout ('15s'): Allows individual requests (including slow responses > 5s)
 *   to run long enough for the workflow's 5-second CancellationScope deadline to explicitly
 *   cancel the slow activity rather than masking cancellation behind a premature server timeout.
 * - scheduleToCloseTimeout ('25s'): Caps total activity duration across up to 3 retry attempts.
 * - heartbeatTimeout ('1500ms'): Detects hung/crashed activity workers while enabling prompt
 *   delivery of workflow cancellation signals during in-flight HTTP calls (~1.2s throttle window).
 * - retryPolicy: Up to 3 attempts with 500ms initial backoff (0.5s + 1.0s = 1.5s total backoff),
 *   so 2 transient failures + 3rd attempt succeed comfortably inside the 5-second deadline.
 */
const { fetchSupplierARates, fetchSupplierBRates } = proxyActivities<typeof activities>({
  startToCloseTimeout: '15s',
  scheduleToCloseTimeout: '25s',
  heartbeatTimeout: '1500ms',
  cancellationType: ActivityCancellationType.WAIT_CANCELLATION_COMPLETED,
  retry: {
    initialInterval: '500ms',
    backoffCoefficient: 2,
    maximumInterval: '2s',
    maximumAttempts: 3,
    nonRetryableErrorTypes: ['NON_RETRYABLE_SUPPLIER_ERROR'],
  },
});

function extractErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    const withCause = error as Error & { cause?: unknown };
    if (withCause.cause instanceof Error && withCause.cause.message) {
      return withCause.cause.message;
    }
    return error.message;
  }
  return String(error);
}

function toSuccessOutcome(
  supplier: SupplierName,
  output: activities.SupplierActivityOutput
): SupplierOutcome {
  const cheapestHotel = findCheapestOffer(output.hotels);
  if (output.hotels.length === 0 || cheapestHotel === null) {
    return {
      supplier,
      status: 'empty',
      hotels: [],
      cheapestHotel: null,
      durationMs: output.durationMs,
    };
  }
  return {
    supplier,
    status: 'success',
    hotels: output.hotels,
    cheapestHotel,
    durationMs: output.durationMs,
  };
}

function toFailureOutcome(
  supplier: SupplierName,
  error: unknown,
  elapsedMs: number,
  timedOutByDeadline: boolean
): SupplierOutcome {
  if (isCancellation(error)) {
    if (timedOutByDeadline) {
      return {
        supplier,
        status: 'timed_out',
        hotels: [],
        cheapestHotel: null,
        durationMs: elapsedMs,
        errorMessage: `${supplier} exceeded response deadline and was cancelled`,
      };
    }
    return {
      supplier,
      status: 'cancelled',
      hotels: [],
      cheapestHotel: null,
      durationMs: elapsedMs,
      errorMessage: `${supplier} was cancelled`,
    };
  }

  return {
    supplier,
    status: 'failed',
    hotels: [],
    cheapestHotel: null,
    durationMs: elapsedMs,
    errorMessage: extractErrorMessage(error),
  };
}

export async function hotelSearchWorkflow(input: HotelSearchInput): Promise<HotelSearchResult> {
  const info = workflowInfo();
  const startedAtMs = Date.now();
  const supplierDeadlineMs = input.supplierDeadlineMs ?? 5000;
  const searchId = input.searchId ?? info.workflowId;

  const progress: WorkflowProgress = {
    status: 'RUNNING',
    phase: 'Querying SupplierA and SupplierB in parallel',
    supplierAStatus: 'pending',
    supplierBStatus: 'pending',
    startedAtMs,
  };

  setHandler(getSearchProgressQuery, () => ({ ...progress }));

  let outcomeA: SupplierOutcome | null = null;
  let outcomeB: SupplierOutcome | null = null;
  let deadlineExpired = false;

  const scopeA = new CancellationScope();
  const scopeB = new CancellationScope();
  const deadlineScope = new CancellationScope();

  const taskA = scopeA
    .run(() =>
      fetchSupplierARates({
        city: input.city,
        checkIn: input.checkIn,
        checkOut: input.checkOut,
        searchId,
        simulation: input.simulationOverrides?.supplierA,
      })
    )
    .then((output) => {
      outcomeA = toSuccessOutcome('SupplierA', output);
      progress.supplierAStatus = outcomeA.status;
    })
    .catch((error: unknown) => {
      outcomeA = toFailureOutcome(
        'SupplierA',
        error,
        Date.now() - startedAtMs,
        deadlineExpired
      );
      progress.supplierAStatus = outcomeA.status;
    });

  const taskB = scopeB
    .run(() =>
      fetchSupplierBRates({
        city: input.city,
        checkIn: input.checkIn,
        checkOut: input.checkOut,
        searchId,
        simulation: input.simulationOverrides?.supplierB,
      })
    )
    .then((output) => {
      outcomeB = toSuccessOutcome('SupplierB', output);
      progress.supplierBStatus = outcomeB.status;
    })
    .catch((error: unknown) => {
      outcomeB = toFailureOutcome(
        'SupplierB',
        error,
        Date.now() - startedAtMs,
        deadlineExpired
      );
      progress.supplierBStatus = outcomeB.status;
    });

  const deadlineTask = deadlineScope
    .run(() => sleep(supplierDeadlineMs))
    .then(() => {
      deadlineExpired = true;
    })
    .catch((error: unknown) => {
      if (!isCancellation(error)) {
        throw error;
      }
    });

  try {
    // Wait until either both suppliers finish or the 5-second response deadline expires.
    await condition(() => (outcomeA !== null && outcomeB !== null) || deadlineExpired);

    if (outcomeA !== null && outcomeB !== null) {
      // Both suppliers settled before the deadline; cancel the timer scope cleanly.
      deadlineScope.cancel();
      await deadlineTask;
    } else if (deadlineExpired) {
      progress.phase = 'Deadline reached; cancelling slow supplier activity';
      if (outcomeA === null) {
        scopeA.cancel();
      }
      if (outcomeB === null) {
        scopeB.cancel();
      }
      await Promise.allSettled([taskA, taskB, deadlineTask]);
    }

    const finalA: SupplierOutcome = outcomeA ?? {
      supplier: 'SupplierA',
      status: 'timed_out',
      hotels: [],
      cheapestHotel: null,
      durationMs: Date.now() - startedAtMs,
      errorMessage: 'SupplierA exceeded response deadline',
    };

    const finalB: SupplierOutcome = outcomeB ?? {
      supplier: 'SupplierB',
      status: 'timed_out',
      hotels: [],
      cheapestHotel: null,
      durationMs: Date.now() - startedAtMs,
      errorMessage: 'SupplierB exceeded response deadline',
    };

    const result = buildHotelSearchResult({
      workflowId: info.workflowId,
      city: input.city,
      checkIn: input.checkIn,
      checkOut: input.checkOut,
      supplierA: finalA,
      supplierB: finalB,
      totalDurationMs: Date.now() - startedAtMs,
    });

    progress.status = result.status;
    progress.phase = 'Completed';
    return result;
  } catch (error: unknown) {
    if (isCancellation(error)) {
      progress.status = 'CANCELLED';
      progress.phase = 'Search cancelled by user';

      // Ensure child activity cancellations complete cleanly before exiting workflow.
      await CancellationScope.nonCancellable(async () => {
        await Promise.allSettled([taskA, taskB, deadlineTask]);
      });
    }
    throw error;
  }
}
