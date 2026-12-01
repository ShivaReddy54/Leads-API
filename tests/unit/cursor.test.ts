import { describe, expect, it } from 'vitest';
import { decodeCursor, encodeCursor } from '../../src/validation/cursor.js';

const CREATED_AT = '2026-12-01T12:34:56.789Z';
const ID = '6f0c3b1e-1a2b-4c3d-9e8f-0a1b2c3d4e5f';

describe('pagination cursor', () => {
  it('round-trips encode -> decode', () => {
    const encoded = encodeCursor(CREATED_AT, ID);
    expect(decodeCursor(encoded)).toEqual({ createdAt: CREATED_AT, id: ID });
  });

  it('uses URL-safe base64url (no + or /)', () => {
    for (let i = 0; i < 50; i++) {
      const iso = new Date(1_700_000_000_000 + i * 86_400_000).toISOString();
      const encoded = encodeCursor(iso, ID);
      expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    }
  });

  it('rejects garbage', () => {
    expect(() => decodeCursor('not-a-cursor!')).toThrowError(/Malformed pagination cursor/);
  });

  it('rejects valid base64url of the wrong shape', () => {
    const wrongShape = Buffer.from(JSON.stringify({ a: 1 })).toString('base64url');
    expect(() => decodeCursor(wrongShape)).toThrowError(/Malformed pagination cursor/);
  });

  it('rejects an invalid date inside the cursor', () => {
    const badDate = Buffer.from(JSON.stringify(['not-a-date', ID])).toString('base64url');
    expect(() => decodeCursor(badDate)).toThrowError(/Malformed pagination cursor/);
  });

  it('rejects an invalid uuid inside the cursor', () => {
    const badId = Buffer.from(JSON.stringify([CREATED_AT, 'not-a-uuid'])).toString('base64url');
    expect(() => decodeCursor(badId)).toThrowError(/Malformed pagination cursor/);
  });

  it('rejects a three-element cursor', () => {
    const triple = Buffer.from(JSON.stringify([CREATED_AT, ID, 'extra'])).toString('base64url');
    expect(() => decodeCursor(triple)).toThrowError(/Malformed pagination cursor/);
  });
});
