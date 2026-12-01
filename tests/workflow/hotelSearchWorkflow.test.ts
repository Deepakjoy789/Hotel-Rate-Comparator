import http from 'http';
import { CancelledFailure } from '@temporalio/activity';
import { WorkflowFailedError } from '@temporalio/client';
import { CancelledFailure as CommonCancelledFailure } from '@temporalio/common';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { Worker } from '@temporalio/worker';
import { createApp } from '../../backend/src/app';
import { supplierAStore, supplierBStore } from '../../backend/src/suppliers';
import {
  createSupplierActivities,
  type SupplierActivityInput,
} from '../../backend/src/temporal/activities/supplierActivities';
import { hotelSearchWorkflow } from '../../backend/src/temporal/workflows/hotelSearchWorkflow';

describe('Temporal hotelSearchWorkflow tests (real @temporalio/testing SDK)', () => {
  let testEnv: TestWorkflowEnvironment;
  let workflowBundle: { codePath: string };
  let httpServer: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    const bundlePath = process.env.TEST_WORKFLOW_BUNDLE_PATH;
    if (!bundlePath) {
      throw new Error('TEST_WORKFLOW_BUNDLE_PATH was not initialized by globalSetup');
    }
    workflowBundle = { codePath: bundlePath };

    const { app } = createApp();
    httpServer = await new Promise<http.Server>((resolve) => {
      const server = app.listen(0, '127.0.0.1', () => resolve(server));
    });
    const addr = httpServer.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind ephemeral Express supplier server');
    }
    baseUrl = `http://127.0.0.1:${addr.port}`;

    testEnv = await TestWorkflowEnvironment.createTimeSkipping();
  });

  afterAll(async () => {
    await testEnv?.teardown();
    await new Promise<void>((resolve, reject) => {
      httpServer.close((err) => (err ? reject(err) : resolve()));
    });
  });

  beforeEach(() => {
    supplierAStore.reset();
    supplierBStore.reset();
  });

  function createObservedWorkerActivities(observers?: {
    onACancelled?: () => void;
    onBCancelled?: () => void;
    onAAttempt?: (attempt: number) => void;
    onBAttempt?: (attempt: number) => void;
    customFetchA?: typeof fetch;
    customFetchB?: typeof fetch;
  }) {
    const baseA = createSupplierActivities({
      supplierAUrl: `${baseUrl}/supplierA/hotels`,
      supplierBUrl: `${baseUrl}/supplierB/hotels`,
      fetchFn: observers?.customFetchA ?? globalThis.fetch,
      heartbeatIntervalMs: 80,
    });
    const baseB = createSupplierActivities({
      supplierAUrl: `${baseUrl}/supplierA/hotels`,
      supplierBUrl: `${baseUrl}/supplierB/hotels`,
      fetchFn: observers?.customFetchB ?? globalThis.fetch,
      heartbeatIntervalMs: 80,
    });

    return {
      async fetchSupplierARates(input: SupplierActivityInput) {
        try {
          const out = await baseA.fetchSupplierARates(input);
          observers?.onAAttempt?.(out.attempts);
          return out;
        } catch (err) {
          if (err instanceof CancelledFailure) {
            observers?.onACancelled?.();
          }
          throw err;
        }
      },
      async fetchSupplierBRates(input: SupplierActivityInput) {
        try {
          const out = await baseB.fetchSupplierBRates(input);
          observers?.onBAttempt?.(out.attempts);
          return out;
        } catch (err) {
          if (err instanceof CancelledFailure) {
            observers?.onBCancelled?.();
          }
          throw err;
        }
      },
    };
  }

  test('Scenario 1: Supplier A cheaper -> returns Supplier A', async () => {
    const worker = await Worker.create({
      connection: testEnv.nativeConnection,
      taskQueue: 'test-q-1',
      workflowBundle,
      activities: createObservedWorkerActivities(),
    });

    const result = await worker.runUntil(
      testEnv.client.workflow.execute(hotelSearchWorkflow, {
        taskQueue: 'test-q-1',
        workflowId: 'wf-scenario-1',
        args: [{ city: 'Delhi', checkIn: '2026-12-10', checkOut: '2026-12-12' }],
      })
    );

    expect(result.status).toBe('COMPLETED');
    expect(result.supplier).toBe('SupplierA');
    expect(result.price).toBe(138);
    expect(result.bestHotel?.name).toBe('The Imperial New Delhi');
  });

  test('Scenario 2: Supplier B cheaper -> returns Supplier B', async () => {
    const worker = await Worker.create({
      connection: testEnv.nativeConnection,
      taskQueue: 'test-q-2',
      workflowBundle,
      activities: createObservedWorkerActivities(),
    });

    const result = await worker.runUntil(
      testEnv.client.workflow.execute(hotelSearchWorkflow, {
        taskQueue: 'test-q-2',
        workflowId: 'wf-scenario-2',
        args: [{ city: 'Bangalore', checkIn: '2026-12-10', checkOut: '2026-12-12' }],
      })
    );

    expect(result.status).toBe('COMPLETED');
    expect(result.supplier).toBe('SupplierB');
    expect(result.price).toBe(109);
    expect(result.bestHotel?.name).toBe('ITC Gardenia Bengaluru');
  });

  test('Scenario 3: Equal prices -> deterministically chooses Supplier A', async () => {
    const equalFetchA: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          supplier: 'SupplierA',
          hotels: [{ hotelId: 'eq-a', name: 'Parity Hotel A', price: 150 }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    const equalFetchB: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          supplier: 'SupplierB',
          hotels: [{ hotelId: 'eq-b', name: 'Parity Hotel B', price: 150 }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );

    const worker = await Worker.create({
      connection: testEnv.nativeConnection,
      taskQueue: 'test-q-3',
      workflowBundle,
      activities: createObservedWorkerActivities({
        customFetchA: equalFetchA,
        customFetchB: equalFetchB,
      }),
    });

    const result = await worker.runUntil(
      testEnv.client.workflow.execute(hotelSearchWorkflow, {
        taskQueue: 'test-q-3',
        workflowId: 'wf-scenario-3',
        args: [{ city: 'Bangalore', checkIn: '2026-12-10', checkOut: '2026-12-12' }],
      })
    );

    expect(result.status).toBe('COMPLETED');
    expect(result.supplier).toBe('SupplierA');
    expect(result.price).toBe(150);
    expect(result.bestHotel?.hotelId).toBe('eq-a');
  });

  test('Scenario 4: Supplier A fails, Supplier B succeeds -> returns Supplier B result', async () => {
    supplierAStore.setConfig({ mode: 'error', delayMs: 0, failCountBeforeSuccess: 2 });

    const worker = await Worker.create({
      connection: testEnv.nativeConnection,
      taskQueue: 'test-q-4',
      workflowBundle,
      activities: createObservedWorkerActivities(),
    });

    const result = await worker.runUntil(
      testEnv.client.workflow.execute(hotelSearchWorkflow, {
        taskQueue: 'test-q-4',
        workflowId: 'wf-scenario-4',
        args: [{ city: 'Bangalore', checkIn: '2026-12-10', checkOut: '2026-12-12' }],
      })
    );

    expect(result.status).toBe('COMPLETED');
    expect(result.supplier).toBe('SupplierB');
    expect(result.suppliers.supplierA.status).toBe('failed');
    expect(result.suppliers.supplierB.status).toBe('success');
  });

  test('Scenario 5: Both suppliers fail -> returns structured FAILED result', async () => {
    supplierAStore.setConfig({ mode: 'error', delayMs: 0, failCountBeforeSuccess: 2 });
    supplierBStore.setConfig({ mode: 'error', delayMs: 0, failCountBeforeSuccess: 2 });

    const worker = await Worker.create({
      connection: testEnv.nativeConnection,
      taskQueue: 'test-q-5',
      workflowBundle,
      activities: createObservedWorkerActivities(),
    });

    const result = await worker.runUntil(
      testEnv.client.workflow.execute(hotelSearchWorkflow, {
        taskQueue: 'test-q-5',
        workflowId: 'wf-scenario-5',
        args: [{ city: 'Bangalore', checkIn: '2026-12-10', checkOut: '2026-12-12' }],
      })
    );

    expect(result.status).toBe('FAILED');
    expect(result.bestHotel).toBeNull();
    expect(result.supplier).toBeNull();
    expect(result.suppliers.supplierA.status).toBe('failed');
    expect(result.suppliers.supplierB.status).toBe('failed');
  });

  test('Scenario 6: One supplier returns empty -> uses available supplier result', async () => {
    supplierBStore.setConfig({ mode: 'empty', delayMs: 0, failCountBeforeSuccess: 2 });

    const worker = await Worker.create({
      connection: testEnv.nativeConnection,
      taskQueue: 'test-q-6',
      workflowBundle,
      activities: createObservedWorkerActivities(),
    });

    const result = await worker.runUntil(
      testEnv.client.workflow.execute(hotelSearchWorkflow, {
        taskQueue: 'test-q-6',
        workflowId: 'wf-scenario-6',
        args: [{ city: 'Bangalore', checkIn: '2026-12-10', checkOut: '2026-12-12' }],
      })
    );

    expect(result.status).toBe('COMPLETED');
    expect(result.supplier).toBe('SupplierA');
    expect(result.suppliers.supplierB.status).toBe('empty');
  });

  test('Scenario 7: Both suppliers return empty -> returns "No hotels found"', async () => {
    supplierAStore.setConfig({ mode: 'empty', delayMs: 0, failCountBeforeSuccess: 2 });
    supplierBStore.setConfig({ mode: 'empty', delayMs: 0, failCountBeforeSuccess: 2 });

    const worker = await Worker.create({
      connection: testEnv.nativeConnection,
      taskQueue: 'test-q-7',
      workflowBundle,
      activities: createObservedWorkerActivities(),
    });

    const result = await worker.runUntil(
      testEnv.client.workflow.execute(hotelSearchWorkflow, {
        taskQueue: 'test-q-7',
        workflowId: 'wf-scenario-7',
        args: [{ city: 'Bangalore', checkIn: '2026-12-10', checkOut: '2026-12-12' }],
      })
    );

    expect(result.status).toBe('NO_HOTELS_FOUND');
    expect(result.message).toBe('No hotels found');
    expect(result.bestHotel).toBeNull();
  });

  test('Scenario 8: Slow supplier > 5s is cancelled via CancellationScope and available result returned', async () => {
    supplierBStore.setConfig({ mode: 'timeout', delayMs: 8500, failCountBeforeSuccess: 2 });

    let supplierBCancelled = false;
    const worker = await Worker.create({
      connection: testEnv.nativeConnection,
      taskQueue: 'test-q-8',
      workflowBundle,
      activities: createObservedWorkerActivities({
        onBCancelled: () => {
          supplierBCancelled = true;
        },
      }),
    });

    const result = await worker.runUntil(
      testEnv.client.workflow.execute(hotelSearchWorkflow, {
        taskQueue: 'test-q-8',
        workflowId: 'wf-scenario-8',
        args: [{ city: 'Bangalore', checkIn: '2026-12-10', checkOut: '2026-12-12' }],
      })
    );

    expect(result.status).toBe('COMPLETED');
    expect(result.supplier).toBe('SupplierA');
    expect(result.suppliers.supplierA.status).toBe('success');
    expect(result.suppliers.supplierB.status).toBe('timed_out');
    expect(supplierBCancelled).toBe(true);
  });

  test('Scenario 9: Supplier A fails twice before succeeding on 3rd attempt via retry policy', async () => {
    supplierAStore.setConfig({ mode: 'flaky', delayMs: 0, failCountBeforeSuccess: 2 });

    let supplierAAttempts = 0;
    const worker = await Worker.create({
      connection: testEnv.nativeConnection,
      taskQueue: 'test-q-9',
      workflowBundle,
      activities: createObservedWorkerActivities({
        onAAttempt: (attempt) => {
          supplierAAttempts = attempt;
        },
      }),
    });

    const result = await worker.runUntil(
      testEnv.client.workflow.execute(hotelSearchWorkflow, {
        taskQueue: 'test-q-9',
        workflowId: 'wf-scenario-9',
        args: [{ city: 'Delhi', checkIn: '2026-12-10', checkOut: '2026-12-12' }],
      })
    );

    expect(supplierAAttempts).toBe(3);
    expect(result.status).toBe('COMPLETED');
    expect(result.supplier).toBe('SupplierA');
    expect(result.suppliers.supplierA.status).toBe('success');
  });

  test('Scenario 10: User cancels request midway -> workflow and activities stop gracefully', async () => {
    supplierAStore.setConfig({ mode: 'delay', delayMs: 4000, failCountBeforeSuccess: 2 });
    supplierBStore.setConfig({ mode: 'delay', delayMs: 4000, failCountBeforeSuccess: 2 });

    let supplierACancelled = false;
    let supplierBCancelled = false;

    const worker = await Worker.create({
      connection: testEnv.nativeConnection,
      taskQueue: 'test-q-10',
      workflowBundle,
      activities: createObservedWorkerActivities({
        onACancelled: () => {
          supplierACancelled = true;
        },
        onBCancelled: () => {
          supplierBCancelled = true;
        },
      }),
    });

    await worker.runUntil(async () => {
      const handle = await testEnv.client.workflow.start(hotelSearchWorkflow, {
        taskQueue: 'test-q-10',
        workflowId: 'wf-scenario-10',
        args: [{ city: 'Bangalore', checkIn: '2026-12-10', checkOut: '2026-12-12' }],
      });

      // Allow both activities to start and send initial heartbeats before cancelling.
      await new Promise((resolve) => setTimeout(resolve, 250));
      await handle.cancel();

      let caught: unknown;
      try {
        await handle.result();
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(WorkflowFailedError);
      const wfErr = caught as WorkflowFailedError;
      expect(wfErr.cause).toBeInstanceOf(CommonCancelledFailure);

      const desc = await handle.describe();
      expect(desc.status.name).toBe('CANCELLED');
      expect(supplierACancelled).toBe(true);
      expect(supplierBCancelled).toBe(true);
    });
  });
});
