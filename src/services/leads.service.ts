// Business rules live here: phone normalization, dedupe, status transitions,
// pagination. Services never touch HTTP; repos never touch business rules.
import * as repo from '../db/leads.repo.js';
import { assertTransition } from '../domain/status-machine.js';
import { NotFoundError } from '../domain/errors.js';
import type { LeadSource, LeadStatus } from '../domain/lead.js';
import { encodeCursor, type PageCursor } from '../validation/cursor.js';
import { normalizePhone } from '../validation/phone.js';
import type { CreateLeadBody, PatchLeadBody } from '../validation/lead.schemas.js';

export async function createLead(body: CreateLeadBody) {
  // Phone is normalized to E.164 BEFORE the insert — that is what makes
  // "(416) 555-0182" and "416.555.0182" land on the same unique key.
  const phone = normalizePhone(body.phone);

  return repo.createOrGetLead({
    name: body.name,
    phone,
    email: body.email ?? null,
    source: body.source,
    budget: body.budget ?? null,
    looking_for: body.looking_for ?? null,
  });
}

export async function getLead(id: string) {
  const lead = await repo.getLeadWithNotes(id);
  if (lead === null) throw new NotFoundError('Lead not found');
  return lead;
}

export interface ListParams {
  status?: LeadStatus;
  source?: LeadSource;
  limit: number;
  cursor?: PageCursor;
}

export async function listLeads(params: ListParams) {
  const { rows, hasMore } = await repo.listLeads(params);
  const last = rows[rows.length - 1];
  const nextCursor = hasMore && last !== undefined ? encodeCursor(last.created_at, last.id) : null;

  return {
    data: rows,
    pagination: { limit: params.limit, has_more: hasMore, next_cursor: nextCursor },
  };
}

export async function updateLead(id: string, body: PatchLeadBody) {
  const existing = await repo.getLeadWithNotes(id);
  if (existing === null) throw new NotFoundError('Lead not found');

  if (body.status !== undefined) {
    // Validate against the status we JUST read, then guard the UPDATE with it.
    assertTransition(existing.status, body.status, body.note !== undefined);
    await repo.updateLeadStatus(id, existing.status, body.status);
  }

  if (body.note !== undefined) {
    await repo.addNoteAndTouchLead(id, body.note);
  }

  const updated = await repo.getLeadWithNotes(id);
  if (updated === null) throw new NotFoundError('Lead not found');
  return updated;
}
