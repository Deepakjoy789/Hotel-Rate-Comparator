import http from 'http';
import request from 'supertest';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { Worker } from '@temporalio/worker';
import { createApp } from '../../backend/src/app';
import { TemporalSearchService } from '../../backend/src/services/temporalSearchService';
import { supplierAStore, supplierBStore } from '../../backend/src/suppliers';
import { createSupplierActivities } from '../../backend/src/temporal/activities/supplierActivities';

describe('End-to-End Express API + TemporalSearchService + Worker', () => {
  let testEnv: TestWorkflowEnvironment;
  let httpServer: http.Server;
  let worker: Worker;
  let workerRunPromise: Promise<void>;
  let app: ReturnType<typeof createApp>['app'];
  let searchService: TemporalSearchService;

  beforeAll(async () => {
    const bundlePath = process.env.TEST_WORKFLOW_BUNDLE_PATH;
    if (!bundlePath) {
      throw new Error('TEST_WORKFLOW_BUNDLE_PATH was not initialized by globalSetup');
    }

    testEnv = await TestWorkflowEnvironment.createTimeSkipping();
    const taskQueue = 'e2e-hotel-comparator';

    searchService = new TemporalSearchService({
      address: 'localhost:7233',
      namespace: 'default',
      taskQueue,
      defaultSupplierDeadlineMs: 5000,
      client: testEnv.client,
    });

    const created = createApp({ orchestrator: searchService });
    app = created.app;

    httpServer = await new Promise<http.Server>((resolve) => {
      const srv = app.listen(0, '127.0.0.1', () => resolve(srv));
    });
    const addr = httpServer.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind ephemeral HTTP server');
    }
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const activities = createSupplierActivities({
      supplierAUrl: `${baseUrl}/supplierA/hotels`,
      supplierBUrl: `${baseUrl}/supplierB/hotels`,
      fetchFn: globalThis.fetch,
      heartbeatIntervalMs: 80,
    });

    worker = await Worker.create({
      connection: testEnv.nativeConnection,
      taskQueue,
      workflowBundle: { codePath: bundlePath },
      activities,
    });

    workerRunPromise = worker.run();
  });

  afterAll(async () => {
    worker?.shutdown();
    await workerRunPromise?.catch(() => undefined);
    await searchService?.close();
    await testEnv?.teardown();
    if (httpServer) {
      await new Promise<void>((resolve, reject) => {
        httpServer.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });

  beforeEach(() => {
    supplierAStore.reset();
    supplierBStore.reset();
  });

  test('POST /api/search-hotels runs full Temporal workflow and returns cheapest hotel', async () => {
    const res = await request(app)
      .post('/api/search-hotels')
      .send({
        city: 'Bangalore',
        checkIn: '2026-12-10',
        checkOut: '2026-12-12',
      })
      .expect(200);

    expect(res.body.status).toBe('COMPLETED');
    expect(res.body.supplier).toBe('SupplierB');
    expect(res.body.price).toBe(109);
    expect(res.body.bestHotel.name).toBe('ITC Gardenia Bengaluru');
    expect(res.body.suppliers.supplierA.status).toBe('success');
    expect(res.body.suppliers.supplierB.status).toBe('success');
  });

  test('POST /api/search-hotels/start + /cancel stops workflow via REST API', async () => {
    await request(app)
      .post('/api/simulation')
      .send({
        supplierA: { mode: 'delay', delayMs: 4000, failCountBeforeSuccess: 2 },
        supplierB: { mode: 'delay', delayMs: 4000, failCountBeforeSuccess: 2 },
      })
      .expect(200);

    const started = await request(app)
      .post('/api/search-hotels/start')
      .send({
        city: 'Mumbai',
        checkIn: '2026-12-10',
        checkOut: '2026-12-12',
      })
      .expect(202);

    const workflowId = started.body.workflowId as string;
    await new Promise((resolve) => setTimeout(resolve, 250));

    const cancelRes = await request(app)
      .post(`/api/search-hotels/${workflowId}/cancel`)
      .expect(200);
    expect(cancelRes.body.status).toBe('CANCELLED');

    let finalStatus = 'RUNNING';
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const statusRes = await request(app).get(`/api/search-hotels/${workflowId}`).expect(200);
      finalStatus = statusRes.body.status as string;
      if (finalStatus !== 'RUNNING') {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    expect(finalStatus).toBe('CANCELLED');
  });
});
