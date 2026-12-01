import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { client, cleanDb, closeDb, PRIMARY_KEY, SECONDARY_KEY } from '../helpers.js';

describe('API key authentication', () => {
  beforeEach(cleanDb);
  afterAll(closeDb);

  it('rejects a request without an API key', async () => {
    const res = await client.get('/api/leads');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(res.body.error.message).toMatch(/x-api-key/i);
  });

  it('rejects a wrong API key', async () => {
    const res = await client.get('/api/leads').set('x-api-key', 'wg_not_a_real_key');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(res.body.error.message).toMatch(/invalid api key/i);
  });

  it('accepts the primary configured key', async () => {
    const res = await client.get('/api/leads').set('x-api-key', PRIMARY_KEY);
    expect(res.status).toBe(200);
  });

  it('accepts a secondary configured key (rotation support)', async () => {
    const res = await client.get('/api/leads').set('x-api-key', SECONDARY_KEY);
    expect(res.status).toBe(200);
  });

  it('auth beats 404: unknown path without a key still returns 401', async () => {
    const res = await client.get('/api/definitely-not-a-route');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('unknown path with a valid key returns 404', async () => {
    const res = await client.get('/api/definitely-not-a-route').set('x-api-key', PRIMARY_KEY);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('health endpoint requires auth too', async () => {
    const res = await client.get('/api/health');
    expect(res.status).toBe(401);
  });
});
