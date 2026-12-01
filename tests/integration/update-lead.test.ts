import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { client, cleanDb, closeDb, createLead, PRIMARY_KEY, sleep } from '../helpers.js';
import * as repo from '../../src/db/leads.repo.js';

const patch = (id: string, body: Record<string, unknown>) =>
  client.patch(`/api/leads/${id}`).set('x-api-key', PRIMARY_KEY).send(body);

/** Brings a fresh lead to the given status through legal moves. */
async function leadInStatus(status: 'contacted' | 'qualified' | 'closed_won' | 'closed_lost') {
  const lead = await createLead({ phone: `+1416555${String(700 + Math.floor(Math.random() * 99)).padStart(4, '0')}` });
  if (status === 'contacted') await patch(lead.id, { status: 'contacted' });
  if (status === 'qualified') {
    await patch(lead.id, { status: 'contacted' });
    await patch(lead.id, { status: 'qualified' });
  }
  if (status === 'closed_won') {
    await patch(lead.id, { status: 'contacted' });
    await patch(lead.id, { status: 'qualified' });
    await patch(lead.id, { status: 'closed_won' });
  }
  if (status === 'closed_lost') {
    await patch(lead.id, { status: 'contacted' });
    await patch(lead.id, { status: 'qualified' });
    await patch(lead.id, { status: 'closed_lost' });
  }
  return lead.id;
}

describe('PATCH /api/leads/:id', () => {
  beforeEach(cleanDb);
  afterAll(closeDb);

  describe('legal transitions', () => {
    it.each([
      ['new', 'contacted'],
      ['new', 'qualified'],
      ['new', 'closed_won'],
      ['new', 'closed_lost'],
      ['contacted', 'qualified'],
      ['contacted', 'closed_won'],
      ['contacted', 'closed_lost'],
      ['qualified', 'closed_won'],
      ['qualified', 'closed_lost'],
    ] as const)('%s -> %s succeeds', async (from, to) => {
      let id: string;
      if (from === 'new') {
        id = (await createLead()).id;
      } else {
        id = await leadInStatus(from);
      }
      const res = await patch(id, { status: to });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe(to);
    });

    it('closed_lost -> contacted succeeds when a note is included', async () => {
      const id = await leadInStatus('closed_lost');
      const res = await patch(id, { status: 'contacted', note: 'Called back, wants to see the new listing.' });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('contacted');
      expect(res.body.data.notes.at(-1).body).toBe('Called back, wants to see the new listing.');
    });
  });

  describe('illegal transitions', () => {
    it.each([
      ['contacted', 'new'],
      ['qualified', 'contacted'],
      ['closed_won', 'contacted'],
      ['closed_won', 'qualified'],
      ['closed_won', 'closed_lost'],
      ['closed_lost', 'qualified'],
      ['closed_lost', 'closed_won'],
    ] as const)('%s -> %s returns 422 with the allowed list', async (from, to) => {
      const id = await leadInStatus(from);
      const res = await patch(id, { status: to });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('INVALID_TRANSITION');
      expect(res.body.error.details[0].allowed).toBeDefined();
      expect(Array.isArray(res.body.error.details[0].allowed)).toBe(true);
    });

    it('never lets a lead go back to new', async () => {
      const id = await leadInStatus('contacted');
      const res = await patch(id, { status: 'new' });
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('INVALID_TRANSITION');
      expect(res.body.error.details[0].allowed).not.toContain('new');
    });

    it('closed_won is terminal', async () => {
      const id = await leadInStatus('closed_won');
      const allowed = (await patch(id, { status: 'contacted' })).body.error.details[0].allowed;
      expect(allowed).toEqual([]);
    });

    it('reopening closed_lost without a note is rejected', async () => {
      const id = await leadInStatus('closed_lost');
      const res = await patch(id, { status: 'contacted' });
      expect(res.status).toBe(422);
      expect(res.body.error.message).toMatch(/note/i);
    });
  });

  describe('notes', () => {
    it('adds a note without changing status', async () => {
      const lead = await createLead();
      const res = await patch(lead.id, { note: 'Left a voicemail.' });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('new');
      expect(res.body.data.notes).toHaveLength(1);
      expect(res.body.data.notes[0].body).toBe('Left a voicemail.');
    });

    it('refreshes updated_at when only a note is added', async () => {
      const lead = await createLead();
      await sleep(15);
      const res = await patch(lead.id, { note: 'Any note' });
      expect(res.status).toBe(200);
      expect(res.body.data.updated_at > lead.updated_at).toBe(true);
    });
  });

  describe('input validation', () => {
    it('rejects a same-status patch', async () => {
      const lead = await createLead(); // starts as new
      const res = await patch(lead.id, { status: 'new' });
      expect(res.status).toBe(422);
      expect(res.body.error.message).toMatch(/already in status 'new'/);
    });

    it('rejects an empty body', async () => {
      const lead = await createLead();
      const res = await patch(lead.id, {});
      expect(res.status).toBe(422);
      expect(res.body.error.message).toMatch(/at least one/i);
    });

    it('rejects fields other than status and note', async () => {
      const lead = await createLead();
      const res = await patch(lead.id, { budget: 5 });
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('INVALID_INPUT');
    });

    it('rejects an unknown status value', async () => {
      const lead = await createLead();
      const res = await patch(lead.id, { status: 'paused' });
      expect(res.status).toBe(422);
      expect(res.body.error.details[0].field).toBe('status');
    });

    it('rejects an empty note after trimming', async () => {
      const lead = await createLead();
      const res = await patch(lead.id, { note: '   ' });
      expect(res.status).toBe(422);
      expect(res.body.error.details[0].field).toBe('note');
    });
  });

  describe('not found / malformed id / concurrency', () => {
    it('returns 404 for an unknown lead', async () => {
      const res = await patch('00000000-0000-4000-8000-000000000000', { note: 'x' });
      expect(res.status).toBe(404);
    });

    it('returns 400 for a malformed id', async () => {
      const res = await patch('not-a-uuid', { note: 'x' });
      expect(res.status).toBe(400);
    });

    it('bumps updated_at on a status change', async () => {
      const lead = await createLead();
      await sleep(15);
      const res = await patch(lead.id, { status: 'contacted' });
      expect(res.body.data.updated_at > lead.updated_at).toBe(true);
    });

    // The optimistic-lock guard lives in the repo (UPDATE ... WHERE status = <the
    // status the caller read>). A single-threaded test runner cannot race two
    // requests through the HTTP layer, so we exercise the guard directly with a
    // stale "expected" status — exactly what a racing second writer produces.
    it('returns 409 when the status changed between read and write (optimistic lock)', async () => {
      const lead = await createLead();
      await patch(lead.id, { status: 'contacted' });

      await expect(repo.updateLeadStatus(lead.id, 'new', 'qualified')).rejects.toMatchObject({
        code: 'CONFLICT',
        httpStatus: 409,
      });
    });
  });
});
