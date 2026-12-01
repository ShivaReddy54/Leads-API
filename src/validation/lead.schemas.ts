import { z } from 'zod';
import { LEAD_SOURCES, LEAD_STATUSES } from '../domain/lead.js';

const sourceEnum = z.enum(LEAD_SOURCES, {
  errorMap: () => ({ message: `source must be one of: ${LEAD_SOURCES.join(', ')}` }),
});

const statusEnum = z.enum(LEAD_STATUSES, {
  errorMap: () => ({ message: `status must be one of: ${LEAD_STATUSES.join(', ')}` }),
});

// .strict() rejects unknown keys. id/status/created_at/updated_at are caught
// earlier with a friendlier "set by the API" message (see controller), but the
// strict schema is what stops any other unknown field.
export const createLeadBodySchema = z
  .object({
    name: z
      .string({ required_error: 'name is required' })
      .trim()
      .min(1, 'name is required')
      .max(200, 'name must be at most 200 characters'),
    phone: z
      .string({ required_error: 'phone is required' })
      .trim()
      .min(1, 'phone is required'),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .max(320, 'email must be at most 320 characters')
      .email('email must be a valid email address')
      .optional(),
    source: sourceEnum,
    budget: z
      .number({ invalid_type_error: 'budget must be a number' })
      .min(0, 'budget must be greater than or equal to 0')
      .max(9999999999.99, 'budget must be at most 9999999999.99')
      .refine(
        (v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6,
        'budget can have at most 2 decimal places'
      )
      .optional(),
    looking_for: z
      .string()
      .trim()
      .max(1000, 'looking_for must be at most 1000 characters')
      .optional(),
  })
  .strict();

export const patchLeadBodySchema = z
  .object({
    status: statusEnum.optional(),
    note: z
      .string()
      .trim()
      .min(1, 'note cannot be empty')
      .max(2000, 'note must be at most 2000 characters')
      .optional(),
  })
  .strict();

export type CreateLeadBody = z.infer<typeof createLeadBodySchema>;
export type PatchLeadBody = z.infer<typeof patchLeadBodySchema>;
