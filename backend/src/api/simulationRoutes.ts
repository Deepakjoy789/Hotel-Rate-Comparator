import type { NextFunction, Request, Response, Router } from 'express';
import express from 'express';
import { supplierAStore, supplierBStore } from '../suppliers';
import { AppError } from '../services/temporalSearchService';
import { simulationBulkUpdateSchema } from './validators';

export function createSimulationRouter(): Router {
  const router = express.Router();

  router.get('/simulation', (_req: Request, res: Response) => {
    res.status(200).json({
      supplierA: supplierAStore.getConfig(),
      supplierB: supplierBStore.getConfig(),
    });
  });

  router.post('/simulation', (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = simulationBulkUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid simulation configuration',
          parsed.error.flatten().fieldErrors
        );
      }

      if (parsed.data.supplierA) {
        supplierAStore.setConfig(parsed.data.supplierA);
      }
      if (parsed.data.supplierB) {
        supplierBStore.setConfig(parsed.data.supplierB);
      }

      res.status(200).json({
        supplierA: supplierAStore.getConfig(),
        supplierB: supplierBStore.getConfig(),
      });
    } catch (error) {
      next(error);
    }
  });

  router.post('/simulation/reset', (_req: Request, res: Response) => {
    res.status(200).json({
      supplierA: supplierAStore.reset(),
      supplierB: supplierBStore.reset(),
    });
  });

  return router;
}
