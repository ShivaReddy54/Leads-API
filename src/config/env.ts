import 'dotenv/config';
import { z } from 'zod';

// Validate environment once at boot and fail fast with a clear message.
const schema = z.object({
  DATABASE_URL: z
    .string({ required_error: 'DATABASE_URL is required' })
    .trim()
    .min(1, 'DATABASE_URL is required'),
  API_KEYS: z
    .string({ required_error: 'API_KEYS is required' })
    .refine(
      (v) => v.split(',').map((k) => k.trim()).filter(Boolean).length >= 1,
      'API_KEYS must contain at least one non-empty key (comma-separated)'
    ),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid or missing environment variables:');
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.') || '(root)'}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = {
  databaseUrl: parsed.data.DATABASE_URL,
  apiKeys: parsed.data.API_KEYS.split(',').map((k) => k.trim()).filter(Boolean),
  nodeEnv: parsed.data.NODE_ENV,
  port: parsed.data.PORT,
};
