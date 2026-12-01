import type { Request, Response, Router } from 'express';
import express from 'express';
import { z } from 'zod';
import { logger } from '../config/logger';
import type {
  HotelOffer,
  SupplierName,
  SupplierSimulationConfig,
  SupplierSimulationOverride,
} from '../types/hotel';

export const supplierSearchSchema = z.object({
  city: z.string().trim().min(1, 'city is required').max(100),
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'checkIn must be YYYY-MM-DD'),
  checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'checkOut must be YYYY-MM-DD'),
  searchId: z.string().trim().min(1).max(128).optional(),
  simulation: z
    .object({
      mode: z.enum(['normal', 'delay', 'timeout', 'empty', 'error', 'flaky']).optional(),
      delayMs: z.number().int().min(0).max(60000).optional(),
      failCountBeforeSuccess: z.number().int().min(0).max(10).optional(),
    })
    .optional(),
});

export const simulationConfigUpdateSchema = z.object({
  mode: z.enum(['normal', 'delay', 'timeout', 'empty', 'error', 'flaky']),
  delayMs: z.number().int().min(0).max(60000).default(0),
  failCountBeforeSuccess: z.number().int().min(0).max(10).default(2),
});

export class SupplierSimulationStore {
  private config: SupplierSimulationConfig = {
    mode: 'normal',
    delayMs: 0,
    failCountBeforeSuccess: 2,
  };

  private readonly attemptCounters = new Map<string, number>();

  getConfig(): SupplierSimulationConfig {
    return { ...this.config };
  }

  setConfig(next: SupplierSimulationConfig): SupplierSimulationConfig {
    this.config = { ...next };
    this.attemptCounters.clear();
    return this.getConfig();
  }

  reset(): SupplierSimulationConfig {
    return this.setConfig({
      mode: 'normal',
      delayMs: 0,
      failCountBeforeSuccess: 2,
    });
  }

  resolveEffectiveConfig(override?: SupplierSimulationOverride): SupplierSimulationConfig {
    if (!override) {
      return this.getConfig();
    }
    return {
      mode: override.mode ?? this.config.mode,
      delayMs: override.delayMs ?? this.config.delayMs,
      failCountBeforeSuccess: override.failCountBeforeSuccess ?? this.config.failCountBeforeSuccess,
    };
  }

  nextAttempt(searchId: string): number {
    if (!this.attemptCounters.has(searchId) && this.attemptCounters.size >= 500) {
      const oldestKey = this.attemptCounters.keys().next().value;
      if (oldestKey !== undefined) {
        this.attemptCounters.delete(oldestKey);
      }
    }
    const current = this.attemptCounters.get(searchId) ?? 0;
    const next = current + 1;
    this.attemptCounters.set(searchId, next);
    return next;
  }
}

/**
 * Waits for `delayMs` milliseconds, resolving early with `false` if the HTTP
 * response stream closes before the timer fires (e.g., Temporal activity cancellation).
 */
export function waitWithDisconnect(res: Response, delayMs: number): Promise<boolean> {
  if (delayMs <= 0) {
    return Promise.resolve(!res.writableEnded && !res.destroyed);
  }

  return new Promise<boolean>((resolve) => {
    let settled = false;

    const cleanup = () => {
      res.off('close', onClose);
    };

    const onClose = () => {
      if (!settled && !res.writableEnded) {
        settled = true;
        clearTimeout(timer);
        cleanup();
        resolve(false);
      }
    };

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        resolve(true);
      }
    }, delayMs);

    res.on('close', onClose);
  });
}

export interface SupplierRouterOptions {
  supplierName: SupplierName;
  store: SupplierSimulationStore;
  getHotelsForCity: (city: string, checkIn: string, checkOut: string) => HotelOffer[];
}

export function createIndependentSupplierRouter(options: SupplierRouterOptions): Router {
  const { supplierName, store, getHotelsForCity } = options;
  const router = express.Router();

  router.post('/hotels', async (req: Request, res: Response) => {
    const parsed = supplierSearchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid supplier search request',
        supplier: supplierName,
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const { city, checkIn, checkOut, searchId = 'default', simulation } = parsed.data;
    if (checkOut <= checkIn) {
      res.status(400).json({
        error: 'checkOut date must be after checkIn date',
        supplier: supplierName,
      });
      return;
    }

    const effective = store.resolveEffectiveConfig(simulation);
    const attempt = store.nextAttempt(searchId);

    const delayToApply =
      effective.mode === 'timeout' ? Math.max(effective.delayMs, 7000) : effective.delayMs;

    logger.debug('Mock supplier request received', {
      supplier: supplierName,
      city,
      searchId,
      attempt,
      mode: effective.mode,
      delayMs: delayToApply,
    });

    if (delayToApply > 0) {
      const completed = await waitWithDisconnect(res, delayToApply);
      if (!completed) {
        logger.info('Mock supplier request aborted by client disconnect', {
          supplier: supplierName,
          searchId,
          attempt,
        });
        return;
      }
    }

    if (effective.mode === 'error') {
      res.status(500).json({
        error: `${supplierName} simulated internal server error`,
        supplier: supplierName,
        code: 'SUPPLIER_ERROR',
        attempt,
      });
      return;
    }

    if (effective.mode === 'flaky' && attempt <= effective.failCountBeforeSuccess) {
      res.status(500).json({
        error: `${supplierName} transient failure (attempt ${attempt} of ${effective.failCountBeforeSuccess} configured failures)`,
        supplier: supplierName,
        code: 'SUPPLIER_TRANSIENT_ERROR',
        attempt,
      });
      return;
    }

    if (effective.mode === 'empty') {
      res.status(200).json({
        supplier: supplierName,
        city,
        checkIn,
        checkOut,
        hotels: [],
        attempt,
      });
      return;
    }

    const hotels = getHotelsForCity(city, checkIn, checkOut);
    res.status(200).json({
      supplier: supplierName,
      city,
      checkIn,
      checkOut,
      hotels,
      attempt,
    });
  });

  router.get('/simulation', (_req: Request, res: Response) => {
    res.status(200).json({
      supplier: supplierName,
      config: store.getConfig(),
    });
  });

  router.post('/simulation', (req: Request, res: Response) => {
    const parsed = simulationConfigUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid simulation configuration',
        supplier: supplierName,
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const updated = store.setConfig(parsed.data);
    logger.info('Supplier simulation updated', { supplier: supplierName, config: updated });
    res.status(200).json({
      supplier: supplierName,
      config: updated,
    });
  });

  router.post('/simulation/reset', (_req: Request, res: Response) => {
    const reset = store.reset();
    res.status(200).json({
      supplier: supplierName,
      config: reset,
    });
  });

  return router;
}
