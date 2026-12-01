import { randomUUID } from 'crypto';
import {
  Client,
  Connection,
  WorkflowExecutionAlreadyStartedError,
  WorkflowFailedError,
  WorkflowNotFoundError,
} from '@temporalio/client';
import { CancelledFailure } from '@temporalio/common';
import { config } from '../config/env';
import { logger } from '../config/logger';
import {
  getSearchProgressQuery,
  hotelSearchWorkflow,
} from '../temporal/workflows/hotelSearchWorkflow';
import type {
  HotelSearchInput,
  HotelSearchResult,
  SupplierOutcome,
  WorkflowProgress,
} from '../types/hotel';

export interface SearchExecutionStatus {
  workflowId: string;
  status: HotelSearchResult['status'];
  progress?: WorkflowProgress;
  result?: HotelSearchResult;
  message: string;
}

export interface HotelSearchOrchestrator {
  searchAndWait(
    input: HotelSearchInput,
    options?: { workflowId?: string }
  ): Promise<HotelSearchResult>;
  startSearch(
    input: HotelSearchInput,
    options?: { workflowId?: string }
  ): Promise<{ workflowId: string; status: 'RUNNING' }>;
  getSearchStatus(workflowId: string): Promise<SearchExecutionStatus>;
  cancelSearch(workflowId: string): Promise<{ workflowId: string; status: 'CANCELLED'; message: string }>;
  close(): Promise<void>;
}

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

function emptyCancelledOutcome(supplier: 'SupplierA' | 'SupplierB'): SupplierOutcome {
  return {
    supplier,
    status: 'cancelled',
    hotels: [],
    cheapestHotel: null,
    durationMs: 0,
    errorMessage: 'Search cancelled by user',
  };
}

function isWorkflowCancelledError(error: unknown): boolean {
  if (error instanceof CancelledFailure) {
    return true;
  }
  if (error instanceof WorkflowFailedError) {
    return error.cause instanceof CancelledFailure;
  }
  return false;
}

export function buildCancelledSearchResult(
  workflowId: string,
  input: HotelSearchInput,
  startedAtMs: number
): HotelSearchResult {
  return {
    workflowId,
    status: 'CANCELLED',
    city: input.city,
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    bestHotel: null,
    price: null,
    supplier: null,
    message: 'Hotel search was cancelled',
    suppliers: {
      supplierA: emptyCancelledOutcome('SupplierA'),
      supplierB: emptyCancelledOutcome('SupplierB'),
    },
    totalDurationMs: Math.max(0, Date.now() - startedAtMs),
  };
}

export class TemporalSearchService implements HotelSearchOrchestrator {
  private connectionPromise: Promise<Connection> | null = null;
  private clientPromise: Promise<Client> | null = null;
  private readonly injectedClient?: Client;

  constructor(
    private readonly options: {
      address: string;
      namespace: string;
      taskQueue: string;
      defaultSupplierDeadlineMs: number;
      client?: Client;
    } = {
      address: config.TEMPORAL_ADDRESS,
      namespace: config.TEMPORAL_NAMESPACE,
      taskQueue: config.TEMPORAL_TASK_QUEUE,
      defaultSupplierDeadlineMs: config.SUPPLIER_RESPONSE_DEADLINE_MS,
    }
  ) {
    this.injectedClient = options.client;
  }

  private async getClient(): Promise<Client> {
    if (this.injectedClient) {
      return this.injectedClient;
    }
    if (!this.clientPromise) {
      this.clientPromise = (async () => {
        try {
          if (!this.connectionPromise) {
            this.connectionPromise = Connection.connect({ address: this.options.address });
          }
          const connection = await this.connectionPromise;
          return new Client({
            connection,
            namespace: this.options.namespace,
          });
        } catch (error) {
          // Clear cached promises on connection failure so future requests can retry.
          this.connectionPromise = null;
          this.clientPromise = null;
          throw new AppError(
            503,
            'TEMPORAL_UNAVAILABLE',
            'Workflow engine is unavailable. Please ensure Temporal server is running.',
            error instanceof Error ? error.message : String(error)
          );
        }
      })();
    }
    return this.clientPromise;
  }

  private buildWorkflowId(provided?: string): string {
    return provided?.trim() || `hotel-search-${randomUUID()}`;
  }

  private normalizeInput(input: HotelSearchInput, workflowId: string): HotelSearchInput {
    return {
      ...input,
      searchId: input.searchId ?? workflowId,
      supplierDeadlineMs: input.supplierDeadlineMs ?? this.options.defaultSupplierDeadlineMs,
    };
  }

  async startSearch(
    input: HotelSearchInput,
    options?: { workflowId?: string }
  ): Promise<{ workflowId: string; status: 'RUNNING' }> {
    const client = await this.getClient();
    const workflowId = this.buildWorkflowId(options?.workflowId);
    const normalizedInput = this.normalizeInput(input, workflowId);

    try {
      await client.workflow.start(hotelSearchWorkflow, {
        taskQueue: this.options.taskQueue,
        workflowId,
        args: [normalizedInput],
      });

      logger.info('Started hotelSearchWorkflow', {
        workflowId,
        city: normalizedInput.city,
        checkIn: normalizedInput.checkIn,
        checkOut: normalizedInput.checkOut,
      });

      return { workflowId, status: 'RUNNING' };
    } catch (error) {
      if (error instanceof WorkflowExecutionAlreadyStartedError) {
        throw new AppError(409, 'DUPLICATE_SEARCH_ID', `Search ${workflowId} already exists`);
      }
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError(
        502,
        'WORKFLOW_START_FAILED',
        'Failed to start hotel search workflow',
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  async searchAndWait(
    input: HotelSearchInput,
    options?: { workflowId?: string }
  ): Promise<HotelSearchResult> {
    const startedAtMs = Date.now();
    const { workflowId } = await this.startSearch(input, options);
    const client = await this.getClient();
    const handle = client.workflow.getHandle(workflowId);

    try {
      return await handle.result();
    } catch (error) {
      if (isWorkflowCancelledError(error)) {
        logger.info('hotelSearchWorkflow completed with cancellation', { workflowId });
        return buildCancelledSearchResult(workflowId, input, startedAtMs);
      }
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError(
        502,
        'WORKFLOW_EXECUTION_FAILED',
        'Hotel search workflow failed unexpectedly',
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  async getSearchStatus(workflowId: string): Promise<SearchExecutionStatus> {
    const client = await this.getClient();
    const handle = client.workflow.getHandle(workflowId);

    let description;
    try {
      description = await handle.describe();
    } catch (error) {
      if (error instanceof WorkflowNotFoundError) {
        throw new AppError(404, 'SEARCH_NOT_FOUND', `Search ${workflowId} was not found`);
      }
      throw error;
    }

    const statusName = description.status.name;
    if (statusName === 'RUNNING') {
      try {
        const progress = await handle.query(getSearchProgressQuery);
        return {
          workflowId,
          status: 'RUNNING',
          progress,
          message: progress.phase,
        };
      } catch {
        return {
          workflowId,
          status: 'RUNNING',
          message: 'Search in progress',
        };
      }
    }

    if (statusName === 'COMPLETED') {
      const result = await handle.result();
      return {
        workflowId,
        status: result.status,
        result,
        message: result.message,
      };
    }

    if (statusName === 'CANCELLED' || statusName === 'TERMINATED') {
      return {
        workflowId,
        status: 'CANCELLED',
        message: 'Hotel search was cancelled',
      };
    }

    return {
      workflowId,
      status: 'FAILED',
      message: `Workflow ended with status ${statusName}`,
    };
  }

  async cancelSearch(
    workflowId: string
  ): Promise<{ workflowId: string; status: 'CANCELLED'; message: string }> {
    const client = await this.getClient();
    const handle = client.workflow.getHandle(workflowId);

    try {
      await handle.cancel();
      logger.info('Requested cancellation for hotelSearchWorkflow', { workflowId });
      return {
        workflowId,
        status: 'CANCELLED',
        message: 'Cancellation request sent to workflow',
      };
    } catch (error) {
      if (error instanceof WorkflowNotFoundError) {
        throw new AppError(404, 'SEARCH_NOT_FOUND', `Search ${workflowId} was not found`);
      }
      throw new AppError(
        502,
        'WORKFLOW_CANCEL_FAILED',
        'Failed to cancel hotel search workflow',
        error instanceof Error ? error.message : String(error)
      );
    }
  }

  async close(): Promise<void> {
    if (this.connectionPromise) {
      const conn = await this.connectionPromise.catch(() => null);
      await conn?.close();
      this.connectionPromise = null;
      this.clientPromise = null;
    }
  }
}
