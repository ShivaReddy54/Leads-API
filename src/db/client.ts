import postgres from 'postgres';
import { env } from '../config/env.js';

// Runtime connection: Supabase transaction pooler.
// prepare: false is REQUIRED behind a transaction pooler (PgBouncer) — prepared
// statements and pooling don't mix, and otherwise you get sporadic
// "prepared statement does not exist" errors on serverless.
export const sql = postgres(env.databaseUrl, {
  prepare: false,
  max: 10,
  idle_timeout: 20,
  connect_timeout: 10,
});
