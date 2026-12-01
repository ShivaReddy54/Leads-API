import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { client, cleanDb, closeDb, createLead, createLeads, PRIMARY_KEY } from '../helpers.js';

describe('GET /api/leads (list, filter, paginate)', () => {
  beforeEach(cleanDb);
  afterAll(closeDb);

  it('returns an empty list on a fresh database', async () => {
    const res = await client.get('/api/leads').set('x-api-key', PRIMARY_KEY);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.pagination).toEqual({ limit: 20, has_more: false, next_cursor: null });
  });

  it('defaults to limit 20 and reports has_more', async () => {
    await createLeads(25);
    const res = await client.get('/api/leads').set('x-api-key', PRIMARY_KEY);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(20);
    expect(res.body.pagination.limit).toBe(20);
    expect(res.body.pagination.has_more).toBe(true);
    expect(typeof res.body.pagination.next_cursor).toBe('string');
  });

  it('honours a custom limit', async () => {
    await createLeads(7);
    const res = await client.get('/api/leads?limit=5').set('x-api-key', PRIMARY_KEY);
    expect(res.body.data).toHaveLength(5);
    expect(res.body.pagination.has_more).toBe(true);
  });

  it('rejects invalid limits with 400', async () => {
    for (const limit of ['0', '101', 'abc']) {
      const res = await client.get(`/api/leads?limit=${limit}`).set('x-api-key', PRIMARY_KEY);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('walks every page without duplicates or gaps (keyset pagination)', async () => {
    await createLeads(25);

    const seen = new Set<string>();
    let cursor: string | null = null;
    let pages = 0;

    for (;;) {
      const url: string = `/api/leads?limit=10${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
      const res = await client.get(url).set('x-api-key', PRIMARY_KEY);
      expect(res.status).toBe(200);

      for (const lead of res.body.data) {
        expect(seen.has(lead.id)).toBe(false); // no duplicates
        seen.add(lead.id);
      }

      pages += 1;
      cursor = res.body.pagination.next_cursor;
      if (cursor === null) break;
      expect(res.body.pagination.has_more).toBe(true);
    }

    expect(seen.size).toBe(25); // no gaps either
    expect(pages).toBe(3);
  });

  it('orders newest first', async () => {
    await createLead({ name: 'Older', phone: '+14165550201' });
    await createLead({ name: 'Newer', phone: '+14165550202' });
    const res = await client.get('/api/leads').set('x-api-key', PRIMARY_KEY);
    expect(res.body.data[0].name).toBe('Newer');
    expect(res.body.data[1].name).toBe('Older');
  });

  it('filters by status', async () => {
    const a = await createLead({ phone: '+14165550301' });
    const b = await createLead({ phone: '+14165550302' });
    await client.patch(`/api/leads/${b.id}`).set('x-api-key', PRIMARY_KEY).send({ status: 'contacted' });

    const res = await client.get('/api/leads?status=contacted').set('x-api-key', PRIMARY_KEY);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].id).toBe(b.id);

    const newOnly = await client.get('/api/leads?status=new').set('x-api-key', PRIMARY_KEY);
    expect(newOnly.body.data.map((l: { id: string }) => l.id)).toContain(a.id);
    expect(newOnly.body.data.map((l: { id: string }) => l.id)).not.toContain(b.id);
  });

  it('filters by source and combines with status', async () => {
    const a = await createLead({ phone: '+14165550401', source: 'website' });
    const b = await createLead({ phone: '+14165550402', source: 'instagram' });
    await client.patch(`/api/leads/${a.id}`).set('x-api-key', PRIMARY_KEY).send({ status: 'contacted' });
    await client.patch(`/api/leads/${b.id}`).set('x-api-key', PRIMARY_KEY).send({ status: 'contacted' });

    const res = await client
      .get('/api/leads?status=contacted&source=instagram')
      .set('x-api-key', PRIMARY_KEY);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].source).toBe('instagram');
  });

  it('rejects unknown filter values with 422', async () => {
    const badStatus = await client.get('/api/leads?status=paused').set('x-api-key', PRIMARY_KEY);
    expect(badStatus.status).toBe(422);
    expect(badStatus.body.error.code).toBe('INVALID_INPUT');

    const badSource = await client.get('/api/leads?source=tiktok').set('x-api-key', PRIMARY_KEY);
    expect(badSource.status).toBe(422);
  });

  it('rejects a tampered cursor with 400', async () => {
    const garbage = await client
      .get('/api/leads?cursor=not-a-real-cursor')
      .set('x-api-key', PRIMARY_KEY);
    expect(garbage.status).toBe(400);
    expect(garbage.body.error.code).toBe('VALIDATION_ERROR');

    // Valid base64url of the wrong shape.
    const wrongShape = Buffer.from(JSON.stringify({ a: 1 })).toString('base64url');
    const wrong = await client
      .get(`/api/leads?cursor=${wrongShape}`)
      .set('x-api-key', PRIMARY_KEY);
    expect(wrong.status).toBe(400);
  });

  it('keeps list items light: no notes field', async () => {
    await createLead({ phone: '+14165550501' });
    const res = await client.get('/api/leads').set('x-api-key', PRIMARY_KEY);
    expect(res.body.data.length).toBeGreaterThan(0);
    for (const lead of res.body.data) {
      expect('notes' in lead).toBe(false);
    }
  });
});
