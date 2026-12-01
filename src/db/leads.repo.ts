// ALL SQL lives in this file — nothing else in the app touches the database.
import { sql } from './client.js';
import { ConflictError, NotFoundError } from '../domain/errors.js';
import type { LeadSource, LeadStatus } from '../domain/lead.js';
import type { PageCursor } from '../validation/cursor.js';

export interface LeadRow {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  source: LeadSource;
  budget: string | null; // numeric columns come back from postgres.js as strings
  looking_for: string | null;
  status: LeadStatus;
  created_at: Date;
  updated_at: Date;
}

export interface NoteRow {
  id: string;
  lead_id: string;
  body: string;
  created_at: Date;
}

export interface NoteApi {
  id: string;
  body: string;
  created_at: string;
}

export interface LeadApi {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  source: LeadSource;
  budget: number | null;
  looking_for: string | null;
  status: LeadStatus;
  created_at: string;
  updated_at: string;
}

function toLeadApi(row: LeadRow): LeadApi {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    source: row.source,
    // numeric -> string -> number: the API must speak JSON numbers
    budget: row.budget === null ? null : Number(row.budget),
    looking_for: row.looking_for,
    status: row.status,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

function toNoteApi(row: NoteRow): NoteApi {
  return { id: row.id, body: row.body, created_at: row.created_at.toISOString() };
}

export interface CreateLeadInput {
  name: string;
  phone: string;
  email: string | null;
  source: LeadSource;
  budget: number | null;
  looking_for: string | null;
}

/**
 * Creates a lead, or — when the normalized phone already exists — returns the
 * existing lead and appends a system note about the re-submission.
 *
 * Both the conflict check and the note insert happen inside ONE transaction:
 * the unique constraint makes this race-proof even under concurrent inserts,
 * and re-submitting never overwrites the original lead's data.
 */
export async function createOrGetLead(
  input: CreateLeadInput
): Promise<{ created: boolean; lead: LeadApi; notes: NoteApi[] }> {
  return sql.begin(async (tx) => {
    const inserted = await tx<LeadRow[]>`
      insert into leads (name, phone, email, source, budget, looking_for)
      values (${input.name}, ${input.phone}, ${input.email}, ${input.source}, ${input.budget}, ${input.looking_for})
      on conflict (phone) do nothing
      returning *`;

    const newRow = inserted[0];
    if (newRow !== undefined) {
      return { created: true, lead: toLeadApi(newRow), notes: [] };
    }

    // ON CONFLICT returned nothing -> this phone already exists. Select it
    // inside the SAME transaction (a separate query outside would re-open the
    // race the constraint just closed).
    const existingRows = await tx<LeadRow[]>`select * from leads where phone = ${input.phone}`;
    const existing = existingRows[0];
    if (existing === undefined) {
      throw new Error(
        'Unique conflict on leads.phone but no existing row found — impossible inside one transaction'
      );
    }

    const today = new Date().toISOString().slice(0, 10);
    let body = `Duplicate submission via ${input.source} on ${today}`;
    if (input.name !== existing.name) body += `; name given: ${input.name}`;
    await tx`insert into lead_notes (lead_id, body) values (${existing.id}, ${body})`;

    const notes = await tx<NoteRow[]>`
      select * from lead_notes where lead_id = ${existing.id} order by created_at asc`;

    return { created: false, lead: toLeadApi(existing), notes: notes.map(toNoteApi) };
  });
}

export async function getLeadWithNotes(
  id: string
): Promise<(LeadApi & { notes: NoteApi[] }) | null> {
  const rows = await sql<LeadRow[]>`select * from leads where id = ${id}`;
  const row = rows[0];
  if (row === undefined) return null;
  const notes = await sql<NoteRow[]>`
    select * from lead_notes where lead_id = ${id} order by created_at asc`;
  return { ...toLeadApi(row), notes: notes.map(toNoteApi) };
}

export interface ListLeadsInput {
  status?: LeadStatus;
  source?: LeadSource;
  limit: number;
  cursor?: PageCursor;
}

/**
 * Keyset pagination: fetch limit + 1 rows to detect has_more without a COUNT.
 * The cursor predicate is a row-value comparison that walks the composite
 * index (created_at desc, id desc) — constant cost at any depth, unlike OFFSET.
 */
export async function listLeads(
  input: ListLeadsInput
): Promise<{ rows: LeadApi[]; hasMore: boolean }> {
  // Compose the WHERE clause by nesting fragments (postgres.js "nesting"):
  // each optional condition appends to the previous fragment.
  let predicate = sql`true`;
  if (input.status !== undefined) predicate = sql`${predicate} and status = ${input.status}`;
  if (input.source !== undefined) predicate = sql`${predicate} and source = ${input.source}`;
  if (input.cursor !== undefined) {
    predicate = sql`${predicate} and (created_at, id) < (${input.cursor.createdAt}::timestamptz, ${input.cursor.id}::uuid)`;
  }

  const rows = await sql<LeadRow[]>`
    select * from leads
    where ${predicate}
    order by created_at desc, id desc
    limit ${input.limit + 1}`;

  const hasMore = rows.length > input.limit;
  const page = hasMore ? rows.slice(0, input.limit) : rows;
  return { rows: page.map(toLeadApi), hasMore };
}

/**
 * Optimistic-lock status update: only succeeds when the status is still what
 * the caller read. Two agents racing on one lead produce one winner and one
 * clean 409 instead of a silent double-update.
 */
export async function updateLeadStatus(
  id: string,
  expectedCurrent: LeadStatus,
  next: LeadStatus
): Promise<LeadRow> {
  const rows = await sql<LeadRow[]>`
    update leads set status = ${next}
    where id = ${id} and status = ${expectedCurrent}
    returning *`;

  const row = rows[0];
  if (row !== undefined) return row;

  // Zero rows: the lead either does not exist (404) or its status changed
  // between the caller's read and this write (409).
  const stillExists = await sql<LeadRow[]>`select * from leads where id = ${id}`;
  if (stillExists.length === 0) throw new NotFoundError('Lead not found');
  throw new ConflictError('This lead was just updated by someone else — re-fetch it and retry', [
    { field: 'status', issue: `expected the lead to still be in status '${expectedCurrent}'` },
  ]);
}

export async function addNoteAndTouchLead(leadId: string, body: string): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`insert into lead_notes (lead_id, body) values (${leadId}, ${body})`;
    // A note insert doesn't fire the leads trigger, so touch the lead
    // explicitly to keep updated_at meaningful.
    await tx`update leads set updated_at = now() where id = ${leadId}`;
  });
}
