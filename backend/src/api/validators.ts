import { z } from 'zod';

const simulationOverrideSchema = z
  .object({
    mode: z.enum(['normal', 'delay', 'timeout', 'empty', 'error', 'flaky']).optional(),
    delayMs: z.number().int().min(0).max(60000).optional(),
    failCountBeforeSuccess: z.number().int().min(0).max(10).optional(),
  })
  .optional();

function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [year, month, day] = dateStr.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

export const searchHotelsBodySchema = z
  .object({
    city: z.string().trim().min(1, 'City is required').max(100, 'City is too long'),
    checkIn: z.string().refine(isValidCalendarDate, 'checkIn must be a valid YYYY-MM-DD date'),
    checkOut: z.string().refine(isValidCalendarDate, 'checkOut must be a valid YYYY-MM-DD date'),
    workflowId: z
      .string()
      .trim()
      .min(3)
      .max(128)
      .regex(/^[a-zA-Z0-9_-]+$/, 'workflowId may contain only letters, numbers, _ and -')
      .optional(),
    supplierDeadlineMs: z.number().int().min(100).max(30000).optional(),
    simulationOverrides: z
      .object({
        supplierA: simulationOverrideSchema,
        supplierB: simulationOverrideSchema,
      })
      .optional(),
  })
  .refine((data) => data.checkOut > data.checkIn, {
    message: 'Check-out date must be after check-in date',
    path: ['checkOut'],
  });

export const workflowIdParamSchema = z.object({
  workflowId: z
    .string()
    .trim()
    .min(1, 'workflowId is required')
    .max(128)
    .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid workflowId format'),
});

export const simulationBulkUpdateSchema = z.object({
  supplierA: z
    .object({
      mode: z.enum(['normal', 'delay', 'timeout', 'empty', 'error', 'flaky']),
      delayMs: z.number().int().min(0).max(60000).default(0),
      failCountBeforeSuccess: z.number().int().min(0).max(10).default(2),
    })
    .optional(),
  supplierB: z
    .object({
      mode: z.enum(['normal', 'delay', 'timeout', 'empty', 'error', 'flaky']),
      delayMs: z.number().int().min(0).max(60000).default(0),
      failCountBeforeSuccess: z.number().int().min(0).max(10).default(2),
    })
    .optional(),
});
