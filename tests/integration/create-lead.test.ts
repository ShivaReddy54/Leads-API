import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { client, cleanDb, closeDb, createLead, PRIMARY_KEY, sleep } from '../helpers.js';

describe('POST /api/leads', () => {
  beforeEach(cleanDb);
  afterAll(closeDb);

  it('creates a lead with sensible defaults', async () => {
    const res = await client
      .post('/api/leads')
      .set('x-api-key', PRIMARY_KEY)
      .send({
        name: '  Shiva Reddy  ',
        phone: '(416) 555-7788',
        email: 'Shiva.Reddy@Example.COM',
        source: 'website',
        budget: 750000.5,
        looking_for: '  3-bed detached in Brampton  ',
      });

    expect(res.status).toBe(201);
    expect(res.headers.location).toBe(`/api/leads/${res.body.data.id}`);
    expect(res.body.duplicate).toBeUndefined();

    const lead = res.body.data;
    expect(lead.name).toBe('Shiva Reddy');           // trimmed
    expect(lead.phone).toBe('+14165557788');          // normalized to E.164
    expect(lead.email).toBe('shiva.reddy@example.com'); // lowercased
    expect(lead.source).toBe('website');
    expect(lead.budget).toBe(750000.5);               // a JSON number, not a string
    expect(lead.looking_for).toBe('3-bed detached in Brampton');
    expect(lead.status).toBe('new');                  // set by the API
    expect(lead.notes).toEqual([]);                   // no notes yet
    expect(lead.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(lead.updated_at).toBe(lead.created_at);
  });

  // Every accepted messy format must normalize to the same E.164 number, and
  // re-submitting the same person is idempotent (200 + duplicate flag).
  const FORMATS = [
    '(416) 555-0182',
    '416.555.0182',
    '416-555-0182',
    '+1 416 555 0182',
    '1-416-555-0182',
    '4165550182',
  ];

  it('normalizes every messy format to the same lead (and dedupes)', async () => {
    let firstId = '';

    for (const phone of FORMATS) {
      const res = await client
        .post('/api/leads')
        .set('x-api-key', PRIMARY_KEY)
        .send({ name: 'Format Test', phone, source: 'website' });

      expect(res.body.data.phone).toBe('+14165550182');

      if (firstId === '') {
        expect(res.status).toBe(201);
        firstId = res.body.data.id;
      } else {
        expect(res.status).toBe(200);
        expect(res.body.duplicate).toBe(true);
        expect(res.body.data.id).toBe(firstId);
      }
    }
  });

  const INVALID_PHONES = ['555-0182', '416-555-018', '416-555-01829', 'abc', '+1 116 555 0182'];

  it.each(INVALID_PHONES)('rejects invalid phone %s with 422', async (phone) => {
    const res = await client
      .post('/api/leads')
      .set('x-api-key', PRIMARY_KEY)
      .send({ name: 'Bad Phone', phone, source: 'website' });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('INVALID_INPUT');
    expect(res.body.error.details[0].field).toBe('phone');
  });

  it('rejects non-North-American phone numbers', async () => {
    const res = await client
      .post('/api/leads')
      .set('x-api-key', PRIMARY_KEY)
      .send({ name: 'UK Buyer', phone: '+44 20 7946 0958', source: 'referral' });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('INVALID_INPUT');
    expect(res.body.error.message).toMatch(/North American/i);
  });

  it('rejects an invalid email', async () => {
    const res = await client
      .post('/api/leads')
      .set('x-api-key', PRIMARY_KEY)
      .send({ name: 'Bad Email', phone: '+14165550111', email: 'not-an-email', source: 'website' });

    expect(res.status).toBe(422);
    expect(res.body.error.details[0].field).toBe('email');
  });

  it('rejects an invalid or missing source', async () => {
    const bad = await client
      .post('/api/leads')
      .set('x-api-key', PRIMARY_KEY)
      .send({ name: 'A', phone: '+14165550112', source: 'tiktok' });
    expect(bad.status).toBe(422);
    expect(bad.body.error.details[0].field).toBe('source');

    const missing = await client
      .post('/api/leads')
      .set('x-api-key', PRIMARY_KEY)
      .send({ name: 'A', phone: '+14165550112' });
    expect(missing.status).toBe(422);
    expect(missing.body.error.details[0].field).toBe('source');
  });

  it('rejects missing name or phone', async () => {
    const noName = await client
      .post('/api/leads')
      .set('x-api-key', PRIMARY_KEY)
      .send({ phone: '+14165550113', source: 'website' });
    expect(noName.status).toBe(422);
    expect(noName.body.error.details[0].field).toBe('name');

    const noPhone = await client
      .post('/api/leads')
      .set('x-api-key', PRIMARY_KEY)
      .send({ name: 'A', source: 'website' });
    expect(noPhone.status).toBe(422);
    expect(noPhone.body.error.details[0].field).toBe('phone');
  });

  it('validates budget: negative, string, and 3-decimal values are rejected', async () => {
    for (const budget of [-5, '500000', 100.555]) {
      const res = await client
        .post('/api/leads')
        .set('x-api-key', PRIMARY_KEY)
        .send({ name: 'Budget Test', phone: '+14165550114', source: 'website', budget });
      expect(res.status).toBe(422);
      expect(res.body.error.details[0].field).toBe('budget');
    }
  });

  it('rejects API-set fields with a clear message', async () => {
    for (const field of ['status', 'id', 'created_at', 'updated_at']) {
      const res = await client
        .post('/api/leads')
        .set('x-api-key', PRIMARY_KEY)
        .send({ name: 'S', phone: '+14165550115', source: 'website', [field]: 'whatever' });
      expect(res.status).toBe(422);
      expect(res.body.error.message).toMatch(/set by the API/);
    }
  });

  it('rejects unknown fields (strict schema)', async () => {
    const res = await client
      .post('/api/leads')
      .set('x-api-key', PRIMARY_KEY)
      .send({ name: 'S', phone: '+14165550116', source: 'website', nickname: ' Shiv ' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('INVALID_INPUT');
  });

  it('duplicate submission returns 200 + duplicate flag + system note, original untouched', async () => {
    const first = await createLead({
      name: 'Original Name',
      phone: '+14165550117',
      source: 'website',
      budget: 500000,
    });

    const res = await client
      .post('/api/leads')
      .set('x-api-key', PRIMARY_KEY)
      .send({ name: 'Original Name', phone: '+1 416 555 0117', source: 'instagram' });

    expect(res.status).toBe(200);
    expect(res.body.duplicate).toBe(true);
    expect(res.body.data.id).toBe(first.id);
    expect(res.body.data.name).toBe('Original Name');
    expect(res.body.data.budget).toBe(500000); // original data never overwritten
    expect(res.body.data.source).toBe('website');

    const today = new Date().toISOString().slice(0, 10);
    expect(res.body.data.notes[0].body).toBe(`Duplicate submission via instagram on ${today}`);
  });

  it('notes the alternate name when a duplicate arrives with a different name', async () => {
    await createLead({ name: 'Priya Sharma', phone: '+14165550118', source: 'website' });
    await sleep(10); // notes are ordered by created_at; keep them clearly apart

    const res = await client
      .post('/api/leads')
      .set('x-api-key', PRIMARY_KEY)
      .send({ name: 'Priya S. Sharma', phone: '416-555-0118', source: 'referral' });

    expect(res.status).toBe(200);
    const note = res.body.data.notes.at(-1);
    expect(note.body).toMatch(/Duplicate submission via referral/);
    expect(note.body).toMatch(/name given: Priya S\. Sharma/);
  });

  it('rejects a JSON body that is not an object', async () => {
    const res = await client
      .post('/api/leads')
      .set('x-api-key', PRIMARY_KEY)
      .set('Content-Type', 'application/json')
      .send('"just a string"');
    expect(res.status).toBe(422);
    expect(res.body.error.message).toMatch(/JSON object/i);
  });

  it('rejects malformed JSON with 400', async () => {
    const res = await client
      .post('/api/leads')
      .set('x-api-key', PRIMARY_KEY)
      .set('Content-Type', 'application/json')
      .send('{name: ');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.message).toMatch(/not valid JSON/i);
  });
});
