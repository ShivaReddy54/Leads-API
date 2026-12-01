import request from 'supertest';
import { buildApp } from '../src/application.js';
import { sql } from '../src/db/client.js';

if (!process.env.DATABASE_URL) {
  throw new Error(
    'Integration tests need a .env with DATABASE_URL and API_KEYS (see .env.example). ' +
      'For DB-free tests run: npm run test:unit'
  );
}

const keys = (process.env.API_KEYS ?? '').split(',').map((k) => k.trim()).filter(Boolean);
export const PRIMARY_KEY = keys[0] ?? '';
export const SECONDARY_KEY = keys[1] ?? PRIMARY_KEY;

export const app = buildApp();
export const client = request(app);

/** DESTRUCTIVE: wipes all lead data. Integration tests only — dev database only. */
export async function cleanDb(): Promise<void> {
  await sql`truncate table lead_notes, leads`;
}

export async function closeDb(): Promise<void> {
  await sql.end({ timeout: 3 });
}

interface CreatedLead {
  id: string;
  name: string;
  phone: string;
  status: string;
  created_at: string;
  updated_at: string;
  [key: string]: unknown;
}

/** Creates a lead through the real API; throws loudly if it fails. */
export async function createLead(overrides: Record<string, unknown> = {}): Promise<CreatedLead> {
  const res = await client
    .post('/api/leads')
    .set('x-api-key', PRIMARY_KEY)
    .send({ name: 'Test Lead', phone: '+14165550999', source: 'website', ...overrides });

  if (res.status !== 201 && res.status !== 200) {
    throw new Error(`createLead helper failed (${res.status}): ${JSON.stringify(res.body)}`);
  }
  return res.body.data as CreatedLead;
}

/** Creates n leads with distinct fictional 555-01xx numbers. */
export async function createLeads(n: number): Promise<void> {
  for (let i = 0; i < n; i++) {
    await createLead({
      name: `Bulk Lead ${i + 1}`,
      phone: `+1416555${String(100 + i).padStart(4, '0')}`, // +14165550100 ...
      source: i % 2 === 0 ? 'website' : 'instagram',
    });
  }
}

export const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
