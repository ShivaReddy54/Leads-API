import 'dotenv/config';
import { randomBytes, randomInt } from 'node:crypto';

const baseUrl = (process.env.API_BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
const apiKey = process.env.API_KEYS?.split(',').map((key) => key.trim()).find(Boolean);

if (!apiKey) {
  throw new Error('API_KEYS is missing from .env');
}

interface Lead {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  source: string;
  budget: number | null;
  status: string;
  notes?: Array<{ id: string; body: string; created_at: string }>;
}

interface ApiBody {
  data?: Lead | Lead[];
  duplicate?: boolean;
  pagination?: {
    limit: number;
    has_more: boolean;
    next_cursor: string | null;
  };
  error?: {
    code: string;
    message: string;
  };
  status?: string;
  db?: string;
}

interface ApiResult {
  status: number;
  headers: Headers;
  body: ApiBody;
}

let passed = 0;

function check(label: string, condition: boolean): void {
  if (!condition) throw new Error(`FAIL: ${label}`);
  passed += 1;
  console.log(`PASS ${label}`);
}

async function call(
  path: string,
  options: {
    method?: string;
    key?: string | null;
    body?: unknown;
    rawBody?: string;
  } = {}
): Promise<ApiResult> {
  const headers = new Headers();
  if (options.key !== null) headers.set('x-api-key', options.key ?? apiKey!);

  const body =
    options.rawBody !== undefined
      ? options.rawBody
      : options.body === undefined
        ? undefined
        : JSON.stringify(options.body);
  if (body !== undefined) headers.set('content-type', 'application/json');

  const response = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body,
  });

  return {
    status: response.status,
    headers: response.headers,
    body: (await response.json()) as ApiBody,
  };
}

function expectStatus(result: ApiResult, expected: number, label: string): void {
  if (result.status !== expected) {
    throw new Error(
      `FAIL: ${label} — expected HTTP ${expected}, got ${result.status}: ${JSON.stringify(result.body)}`
    );
  }
  check(label, true);
}

function leadFrom(result: ApiResult): Lead {
  if (result.body.data === undefined || Array.isArray(result.body.data)) {
    throw new Error(`Expected a lead in the response: ${JSON.stringify(result.body)}`);
  }
  return result.body.data;
}

function phoneForRun(used: Set<string>): string {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const phone = `+1416555${String(randomInt(0, 10000)).padStart(4, '0')}`;
    if (!used.has(phone)) {
      used.add(phone);
      return phone;
    }
  }
  throw new Error('Could not generate unique test phone numbers');
}

async function main(): Promise<void> {
  const runId = randomBytes(4).toString('hex');
  const usedPhones = new Set<string>();

  console.log(`Testing ${baseUrl}`);

  const noKey = await call('/api/health', { key: null });
  expectStatus(noKey, 401, 'Reject missing API key');
  check('Missing-key error envelope', noKey.body.error?.code === 'UNAUTHORIZED');

  const badKey = await call('/api/health', { key: 'invalid-smoke-test-key' });
  expectStatus(badKey, 401, 'Reject invalid API key');

  const health = await call('/api/health');
  expectStatus(health, 200, 'GET /api/health');
  check('Health reports database up', health.body.status === 'ok' && health.body.db === 'up');

  const wrongHealthMethod = await call('/api/health', { method: 'POST' });
  expectStatus(wrongHealthMethod, 405, 'Reject unsupported health method');
  check('405 response includes Allow header', wrongHealthMethod.headers.has('allow'));

  const unknownRoute = await call('/api/no-such-route');
  expectStatus(unknownRoute, 404, 'Reject unknown route');

  const malformedJson = await call('/api/leads', { method: 'POST', rawBody: '{name:' });
  expectStatus(malformedJson, 400, 'Reject malformed JSON');
  check('Malformed JSON error code', malformedJson.body.error?.code === 'VALIDATION_ERROR');

  const nonObjectJson = await call('/api/leads', { method: 'POST', rawBody: '"not an object"' });
  expectStatus(nonObjectJson, 422, 'Reject non-object JSON body');

  const missingRequired = await call('/api/leads', {
    method: 'POST',
    body: { name: 'Smoke test', phone: '+14165550123' },
  });
  expectStatus(missingRequired, 422, 'Reject lead with missing source');

  const invalidPhone = await call('/api/leads', {
    method: 'POST',
    body: { name: 'Smoke test', phone: 'not-a-phone', source: 'website' },
  });
  expectStatus(invalidPhone, 422, 'Reject invalid phone');

  const invalidSource = await call('/api/leads', {
    method: 'POST',
    body: { name: 'Smoke test', phone: '+14165550124', source: 'unknown' },
  });
  expectStatus(invalidSource, 422, 'Reject invalid source');

  const createdResponse = await call('/api/leads', {
    method: 'POST',
    body: {
      name: `API smoke ${runId}`,
      phone: phoneForRun(usedPhones),
      email: `SMOKE-${runId}@EXAMPLE.COM`,
      source: 'website',
      budget: 123456.78,
      looking_for: 'API endpoint test',
    },
  });
  expectStatus(createdResponse, 201, 'POST /api/leads creates a lead');
  const created = leadFrom(createdResponse);
  check('Create response has Location header', createdResponse.headers.has('location'));
  check('Create trims name and lowercases email', created.name === `API smoke ${runId}` && created.email === `smoke-${runId}@example.com`);
  check('Create applies defaults and returns numeric budget', created.status === 'new' && created.budget === 123456.78);

  const apiSetField = await call('/api/leads', {
    method: 'POST',
    body: { name: 'Smoke test', phone: '+14165550125', source: 'website', status: 'qualified' },
  });
  expectStatus(apiSetField, 422, 'Reject API-managed fields on create');

  const duplicate = await call('/api/leads', {
    method: 'POST',
    body: {
      name: `Duplicate ${runId}`,
      phone: created.phone,
      source: 'instagram',
    },
  });
  expectStatus(duplicate, 200, 'POST duplicate phone returns existing lead');
  const duplicateLead = leadFrom(duplicate);
  check('Duplicate preserves original lead and flags duplicate', duplicate.body.duplicate === true && duplicateLead.id === created.id && duplicateLead.name === created.name);
  check('Duplicate submission appends a note', (duplicateLead.notes?.length ?? 0) === 1);

  const fetched = await call(`/api/leads/${created.id}`);
  expectStatus(fetched, 200, 'GET /api/leads/:id');
  const fetchedLead = leadFrom(fetched);
  check('Detail includes duplicate note', fetchedLead.notes?.[0]?.body.includes('Duplicate submission via instagram') === true);

  const malformedId = await call('/api/leads/not-a-uuid');
  expectStatus(malformedId, 400, 'Reject malformed lead ID');

  const missingLead = await call('/api/leads/00000000-0000-4000-8000-000000000000');
  expectStatus(missingLead, 404, 'Return 404 for unknown lead ID');

  const emptyPatch = await call(`/api/leads/${created.id}`, { method: 'PATCH', body: {} });
  expectStatus(emptyPatch, 422, 'Reject empty PATCH');

  const invalidPatchStatus = await call(`/api/leads/${created.id}`, {
    method: 'PATCH',
    body: { status: 'paused' },
  });
  expectStatus(invalidPatchStatus, 422, 'Reject invalid PATCH status');

  const secondResponse = await call('/api/leads', {
    method: 'POST',
    body: {
      name: `API smoke list ${runId}`,
      phone: phoneForRun(usedPhones),
      source: 'website',
    },
  });
  expectStatus(secondResponse, 201, 'Create second lead for list and pagination tests');
  const second = leadFrom(secondResponse);

  const reopenResponse = await call('/api/leads', {
    method: 'POST',
    body: {
      name: `API smoke reopen ${runId}`,
      phone: phoneForRun(usedPhones),
      source: 'referral',
    },
  });
  expectStatus(reopenResponse, 201, 'Create lead for reopen transition test');
  const reopenLead = leadFrom(reopenResponse);

  const terminalResponse = await call('/api/leads', {
    method: 'POST',
    body: {
      name: `API smoke terminal ${runId}`,
      phone: phoneForRun(usedPhones),
      source: 'facebook',
    },
  });
  expectStatus(terminalResponse, 201, 'Create lead for terminal transition test');
  const terminalLead = leadFrom(terminalResponse);

  const list = await call('/api/leads');
  expectStatus(list, 200, 'GET /api/leads');
  const listedLeads = Array.isArray(list.body.data) ? list.body.data : [];
  check('List pagination shape is valid', list.body.pagination?.limit === 20 && Array.isArray(list.body.data));
  check('List omits notes and contains created lead', listedLeads.some((lead) => lead.id === created.id && lead.notes === undefined));

  const firstPage = await call('/api/leads?status=new&source=website&limit=1');
  expectStatus(firstPage, 200, 'Filter leads by status, source, and limit');
  const firstPageData = Array.isArray(firstPage.body.data) ? firstPage.body.data : [];
  check('Filtered list contains a new website test lead', firstPageData.some((lead) => lead.id === created.id || lead.id === second.id));
  check('Pagination returns a continuation cursor', firstPage.body.pagination?.has_more === true && typeof firstPage.body.pagination.next_cursor === 'string');

  const cursor = firstPage.body.pagination?.next_cursor;
  if (!cursor) throw new Error('Expected a pagination cursor for the next-page test');
  const secondPage = await call(`/api/leads?status=new&source=website&limit=1&cursor=${encodeURIComponent(cursor)}`);
  expectStatus(secondPage, 200, 'GET /api/leads with next-page cursor');
  const secondPageData = Array.isArray(secondPage.body.data) ? secondPage.body.data : [];
  check('Cursor page contains a different test lead', secondPageData.some((lead) => (lead.id === created.id || lead.id === second.id) && !firstPageData.some((first) => first.id === lead.id)));

  const invalidFilter = await call('/api/leads?status=unknown');
  expectStatus(invalidFilter, 422, 'Reject invalid list filter');

  const invalidLimit = await call('/api/leads?limit=101');
  expectStatus(invalidLimit, 400, 'Reject out-of-range list limit');

  const invalidCursor = await call('/api/leads?cursor=not-a-valid-cursor');
  expectStatus(invalidCursor, 400, 'Reject invalid pagination cursor');

  const contacted = await call(`/api/leads/${created.id}`, {
    method: 'PATCH',
    body: { status: 'contacted', note: 'Smoke test contacted note' },
  });
  expectStatus(contacted, 200, 'PATCH /api/leads/:id updates status and adds note');
  const contactedLead = leadFrom(contacted);
  check('PATCH returns changed status and note', contactedLead.status === 'contacted' && contactedLead.notes?.some((note) => note.body === 'Smoke test contacted note') === true);

  const qualified = await call(`/api/leads/${created.id}`, {
    method: 'PATCH',
    body: { status: 'qualified' },
  });
  expectStatus(qualified, 200, 'Advance lead to qualified');

  const backwardsTransition = await call(`/api/leads/${created.id}`, {
    method: 'PATCH',
    body: { status: 'new' },
  });
  expectStatus(backwardsTransition, 422, 'Reject backwards status transition');
  check('Backwards transition has INVALID_TRANSITION code', backwardsTransition.body.error?.code === 'INVALID_TRANSITION');

  const closeLost = await call(`/api/leads/${reopenLead.id}`, {
    method: 'PATCH',
    body: { status: 'closed_lost' },
  });
  expectStatus(closeLost, 200, 'Move lead to closed_lost');

  const reopenWithoutNote = await call(`/api/leads/${reopenLead.id}`, {
    method: 'PATCH',
    body: { status: 'contacted' },
  });
  expectStatus(reopenWithoutNote, 422, 'Require note when reopening closed_lost lead');

  const reopened = await call(`/api/leads/${reopenLead.id}`, {
    method: 'PATCH',
    body: { status: 'contacted', note: 'Smoke test reopens lead' },
  });
  expectStatus(reopened, 200, 'Reopen closed_lost lead with note');

  const closeWon = await call(`/api/leads/${terminalLead.id}`, {
    method: 'PATCH',
    body: { status: 'closed_won' },
  });
  expectStatus(closeWon, 200, 'Move lead to closed_won');

  const reopenWon = await call(`/api/leads/${terminalLead.id}`, {
    method: 'PATCH',
    body: { status: 'closed_lost' },
  });
  expectStatus(reopenWon, 422, 'Reject transition from terminal closed_won');

  console.log(`\nAll ${passed} endpoint checks passed.`);
  console.log(`Created four test leads in the database; this script does not delete data.`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
