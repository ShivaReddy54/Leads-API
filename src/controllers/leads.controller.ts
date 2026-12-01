// HTTP <-> service glue. Parses and validates input, delegates to the service,
// shapes the response. No business logic here.
import type { NextFunction, Request, Response } from 'express';
import { z, ZodError } from 'zod';
import { InvalidInputError, ValidationError } from '../domain/errors.js';
import { LEAD_SOURCES, LEAD_STATUSES, isLeadSource, isLeadStatus, type LeadSource, type LeadStatus } from '../domain/lead.js';
import { createLeadBodySchema, patchLeadBodySchema } from '../validation/lead.schemas.js';
import { decodeCursor } from '../validation/cursor.js';
import * as leadsService from '../services/leads.service.js';

const uuidSchema = z.string().uuid();

/** Malformed :id must be a 400 — never let an invalid UUID reach Postgres (it would 500). */
function parseId(raw: string): string {
  const parsed = uuidSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ValidationError(`'${raw}' is not a valid lead id (expected a UUID)`, [
      { field: 'id', issue: 'must be a UUID' },
    ]);
  }
  return parsed.data;
}

/** express.json({ strict: false }) lets non-object bodies through; catch them here for a consistent 422. */
function extractBody(req: Request): Record<string, unknown> {
  const body: unknown = req.body;
  if (body === undefined || body === null) return {};
  if (typeof body !== 'object' || Array.isArray(body)) {
    throw new InvalidInputError('Request body must be a JSON object');
  }
  return body as Record<string, unknown>;
}

// These fields are API-set; reject them with a message that says so, instead
// of the generic "unrecognized key" that .strict() would produce.
const API_SET_FIELDS = ['id', 'status', 'created_at', 'updated_at'] as const;

function rejectApiSetFields(body: Record<string, unknown>): void {
  for (const field of API_SET_FIELDS) {
    if (field in body) {
      throw new InvalidInputError(`'${field}' is set by the API and cannot be provided`, [
        { field, issue: 'set by the API' },
      ]);
    }
  }
}

function zodToInvalidInput(err: ZodError): InvalidInputError {
  const details = err.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join('.') : 'body',
    issue: issue.message,
  }));
  return new InvalidInputError('Invalid request body', details);
}

export async function createLead(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = extractBody(req);
    rejectApiSetFields(body);

    const parsed = createLeadBodySchema.safeParse(body);
    if (!parsed.success) throw zodToInvalidInput(parsed.error);

    const result = await leadsService.createLead(parsed.data);

    if (result.created) {
      res.status(201).location(`/api/leads/${result.lead.id}`);
    } else {
      res.status(200);
    }
    res.json({
      data: { ...result.lead, notes: result.notes },
      ...(result.created ? {} : { duplicate: true }),
    });
  } catch (err) {
    next(err);
  }
}

export async function listLeads(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const q = req.query as Record<string, unknown>;

    // Enum filters: a value that isn't one of ours is a 422 (bad data),
    // not a 400 (malformed syntax).
    let status: LeadStatus | undefined;
    if (q.status !== undefined) {
      if (!isLeadStatus(q.status)) {
        throw new InvalidInputError(`'${String(q.status)}' is not a valid status filter`, [
          { field: 'status', issue: `must be one of: ${LEAD_STATUSES.join(', ')}` },
        ]);
      }
      status = q.status;
    }

    let source: LeadSource | undefined;
    if (q.source !== undefined) {
      if (!isLeadSource(q.source)) {
        throw new InvalidInputError(`'${String(q.source)}' is not a valid source filter`, [
          { field: 'source', issue: `must be one of: ${LEAD_SOURCES.join(', ')}` },
        ]);
      }
      source = q.source;
    }

    // limit: syntactic-ish parameter — a bad value is a 400.
    let limit = 20;
    if (q.limit !== undefined) {
      const n = Number(q.limit);
      if (!Number.isInteger(n) || n < 1 || n > 100) {
        throw new ValidationError(`'${String(q.limit)}' is not a valid limit`, [
          { field: 'limit', issue: 'must be an integer between 1 and 100' },
        ]);
      }
      limit = n;
    }

    let cursor;
    if (typeof q.cursor === 'string' && q.cursor !== '') {
      cursor = decodeCursor(q.cursor); // throws ValidationError on tampering
    }

    const page = await leadsService.listLeads({ status, source, limit, cursor });
    res.json(page);
  } catch (err) {
    next(err);
  }
}

export async function getLead(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parseId(req.params.id as string);
    const lead = await leadsService.getLead(id);
    res.json({ data: lead });
  } catch (err) {
    next(err);
  }
}

export async function updateLead(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parseId(req.params.id as string);
    const body = extractBody(req);

    const parsed = patchLeadBodySchema.safeParse(body);
    if (!parsed.success) throw zodToInvalidInput(parsed.error);

    if (parsed.data.status === undefined && parsed.data.note === undefined) {
      throw new InvalidInputError('Provide at least one of "status" or "note"', [
        { field: 'body', issue: 'at least one of "status" or "note" is required' },
      ]);
    }

    const lead = await leadsService.updateLead(id, parsed.data);
    res.json({ data: lead });
  } catch (err) {
    next(err);
  }
}
