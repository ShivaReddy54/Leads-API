import { ValidationError } from '../domain/errors.js';

// Opaque pagination cursor: base64url(JSON [createdAtIso, id]) of the last item
// on a page. base64url (not standard base64) so it is URL-safe without escaping.
export interface PageCursor {
  createdAt: string;
  id: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeCursor(createdAtIso: string, id: string): string {
  return Buffer.from(JSON.stringify([createdAtIso, id]), 'utf8').toString('base64url');
}

/** @throws ValidationError (400) on any tampered or malformed cursor. */
export function decodeCursor(raw: string): PageCursor {
  const fail = (): ValidationError =>
    new ValidationError('Malformed pagination cursor', [
      { field: 'cursor', issue: 'cursor is not a valid pagination cursor' },
    ]);

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  } catch {
    throw fail();
  }

  if (!Array.isArray(parsed) || parsed.length !== 2) throw fail();
  const [createdAt, id] = parsed as [unknown, unknown];
  if (typeof createdAt !== 'string' || typeof id !== 'string') throw fail();
  if (Number.isNaN(Date.parse(createdAt))) throw fail();
  if (!UUID_RE.test(id)) throw fail();

  return { createdAt, id };
}
