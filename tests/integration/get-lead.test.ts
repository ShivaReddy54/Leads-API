import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { client, cleanDb, closeDb, createLead, PRIMARY_KEY, sleep } from '../helpers.js';

describe('GET /api/leads/:id and /api/health', () => {
  beforeEach(cleanDb);
  afterAll(closeDb);

  it('returns a lead with its notes, oldest first', async () => {
    const lead = await createLead({ phone: '+14165550601' });
    await client.patch(`/api/leads/${lead.id}`).set('x-api-key', PRIMARY_KEY).send({ note: 'First note' });
    await sleep(10);
    await client.patch(`/api/leads/${lead.id}`).set('x-api-key', PRIMARY_KEY).send({ note: 'Second note' });

    const res = await client.get(`/api/leads/${lead.id}`).set('x-api-key', PRIMARY_KEY);
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(lead.id);
    expect(res.body.data.notes.map((n: { body: string }) => n.body)).toEqual(['First note', 'Second note']);
    expect(res.body.data.notes[0].created_at <= res.body.data.notes[1].created_at).toBe(true);
  });

  it('returns 404 for a well-formed but unknown UUID', async () => {
    const res = await client
      .get('/api/leads/00000000-0000-4000-8000-000000000000')
      .set('x-api-key', PRIMARY_KEY);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.message).toMatch(/not found/i);
  });

  it('returns 400 (not a 500) for a malformed UUID', async () => {
    for (const bad of ['123', 'not-a-uuid']) {
      const res = await client.get(`/api/leads/${bad}`).set('x-api-key', PRIMARY_KEY);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.details[0].field).toBe('id');
    }
  });

  it('reports database health', async () => {
    const res = await client.get('/api/health').set('x-api-key', PRIMARY_KEY);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', db: 'up' });
  });

  it('returns 405 with an Allow header for DELETE on a lead', async () => {
    const lead = await createLead({ phone: '+14165550602' });
    const res = await client.delete(`/api/leads/${lead.id}`).set('x-api-key', PRIMARY_KEY);
    expect(res.status).toBe(405);
    expect(res.body.error.code).toBe('METHOD_NOT_ALLOWED');
    expect(res.headers.allow).toContain('GET');
    expect(res.headers.allow).toContain('PATCH');
  });
});
