import { z } from 'zod';

export const analyticsQuerySchema = z.object({
  /** How many calendar days (UTC, ending today) the "over time" chart covers. */
  days: z.coerce.number().int().min(7).max(90).default(30),
});
