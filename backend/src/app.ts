import cors from 'cors';
import express, { type Express } from 'express';
import { config } from './config/env';
import { logger } from './config/logger';
import { errorHandler, notFoundHandler } from './api/errorHandler';
import { createSearchRouter } from './api/searchRoutes';
import { createSimulationRouter } from './api/simulationRoutes';
import {
  TemporalSearchService,
  type HotelSearchOrchestrator,
} from './services/temporalSearchService';
import { createSupplierARouter, createSupplierBRouter } from './suppliers';

export interface CreateAppOptions {
  orchestrator?: HotelSearchOrchestrator;
  corsOrigin?: string;
}

export function createApp(options: CreateAppOptions = {}): {
  app: Express;
  orchestrator: HotelSearchOrchestrator;
} {
  const app = express();
  const orchestrator = options.orchestrator ?? new TemporalSearchService();
  const corsOrigin = options.corsOrigin ?? config.CORS_ORIGIN;

  app.use(
    cors({
      origin: corsOrigin.split(',').map((origin) => origin.trim()),
      methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.use((req, res, next) => {
    const startedAt = Date.now();
    res.on('finish', () => {
      logger.debug('HTTP request', {
        method: req.method,
        path: req.path,
        statusCode: res.statusCode,
        durationMs: Date.now() - startedAt,
      });
    });
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'hotel-rate-comparator-backend',
      temporalAddress: config.TEMPORAL_ADDRESS,
      taskQueue: config.TEMPORAL_TASK_QUEUE,
    });
  });

  // Independent mock supplier APIs
  app.use('/supplierA', createSupplierARouter());
  app.use('/supplierB', createSupplierBRouter());

  // Comparator API & Developer simulation controls
  app.use('/api', createSearchRouter(orchestrator));
  app.use('/api', createSimulationRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return { app, orchestrator };
}
