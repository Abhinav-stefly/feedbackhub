import { z } from 'zod';
import { noNulChars } from '../../lib/textRules.js';

// A public update is a short note for CUSTOMERS, like "Shipping next week". Keep it short.
export const updateNoteSchema = z.strictObject({
  body: z.string().trim().min(1).max(500).refine(noNulChars, 'Contains invalid characters'),
});
