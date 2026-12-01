import type { NextFunction, Request, Response, Router } from 'express';
import express from 'express';
import { randomUUID } from 'crypto';
import type { HotelSearchOrchestrator } from '../services/temporalSearchService';
import { AppError } from '../services/temporalSearchService';
import { searchHotelsBodySchema, workflowIdParamSchema } from './validators';

export function createSearchRouter(orchestrator: HotelSearchOrchestrator): Router {
  const router = express.Router();

  /**
   * Synchronous search endpoint: starts the Temporal workflow, waits for its result,
   * and propagates HTTP client disconnects as Temporal workflow cancellations.
   */
  router.post(
    '/search-hotels',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = searchHotelsBodySchema.safeParse(req.body);
        if (!parsed.success) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid hotel search request',
            parsed.error.flatten().fieldErrors
          );
        }

        const {
          city,
          checkIn,
          checkOut,
          workflowId: providedId,
          supplierDeadlineMs,
          simulationOverrides,
        } = parsed.data;
        const workflowId = providedId ?? `hotel-search-${randomUUID()}`;

        const onDisconnect = () => {
          if (!res.writableEnded) {
            void orchestrator.cancelSearch(workflowId).catch(() => undefined);
          }
        };
        res.on('close', onDisconnect);

        try {
          const result = await orchestrator.searchAndWait(
            {
              city,
              checkIn,
              checkOut,
              supplierDeadlineMs,
              simulationOverrides,
            },
            { workflowId }
          );
          if (!res.writableEnded) {
            res.status(200).json(result);
          }
        } finally {
          res.off('close', onDisconnect);
        }
      } catch (error) {
        next(error);
      }
    }
  );

  /**
   * Non-blocking search start endpoint: immediately returns workflowId for live polling
   * and mid-flight cancellation from the frontend.
   */
  router.post(
    '/search-hotels/start',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = searchHotelsBodySchema.safeParse(req.body);
        if (!parsed.success) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid hotel search request',
            parsed.error.flatten().fieldErrors
          );
        }

        const { city, checkIn, checkOut, workflowId, supplierDeadlineMs, simulationOverrides } =
          parsed.data;

        const started = await orchestrator.startSearch(
          {
            city,
            checkIn,
            checkOut,
            supplierDeadlineMs,
            simulationOverrides,
          },
          { workflowId }
        );

        res.status(202).json(started);
      } catch (error) {
        next(error);
      }
    }
  );

  router.get(
    '/search-hotels/:workflowId',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = workflowIdParamSchema.safeParse(req.params);
        if (!parsed.success) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid workflowId parameter',
            parsed.error.flatten().fieldErrors
          );
        }

        const status = await orchestrator.getSearchStatus(parsed.data.workflowId);
        res.status(200).json(status);
      } catch (error) {
        next(error);
      }
    }
  );

  router.post(
    '/search-hotels/:workflowId/cancel',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = workflowIdParamSchema.safeParse(req.params);
        if (!parsed.success) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid workflowId parameter',
            parsed.error.flatten().fieldErrors
          );
        }

        const cancelled = await orchestrator.cancelSearch(parsed.data.workflowId);
        res.status(200).json(cancelled);
      } catch (error) {
        next(error);
      }
    }
  );

  router.delete(
    '/search-hotels/:workflowId',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const parsed = workflowIdParamSchema.safeParse(req.params);
        if (!parsed.success) {
          throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid workflowId parameter',
            parsed.error.flatten().fieldErrors
          );
        }

        const cancelled = await orchestrator.cancelSearch(parsed.data.workflowId);
        res.status(200).json(cancelled);
      } catch (error) {
        next(error);
      }
    }
  );

  return router;
}
