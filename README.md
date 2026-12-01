# Leads API

A small REST API that collects real estate leads from every channel (website forms, Instagram, Facebook ads, phone, referrals) into one place, and lets agents list leads and work them through a status pipeline.

**Live API:** `https://<your-project>.vercel.app` (update this line after deploying)
**Auth:** every request needs an `x-api-key` header.

## Stack and why

- **Node + Express 4 + TypeScript** — the brief allows anything that runs on Vercel; a focused REST API is Express' home turf, and TypeScript catches the kind of shape mistakes messy lead data produces.
- **postgres.js (raw SQL, no ORM)** — the interesting parts of this problem *are* SQL: `ON CONFLICT` for race-proof dedupe, row-value comparisons for keyset pagination, CHECK constraints for data integrity. An ORM would only hide them.
- **Zod** for request validation, **libphonenumber-js** for phone normalization, **Vitest + supertest** for tests.

## Run locally

Prereqs: Node 20+, a (free) Supabase project.

```bash
npm install
cp .env.example .env          # fill in your Supabase URLs and API keys
npm run migrate               # creates tables, constraints, indexes (uses DIRECT_URL)
npm run seed                  # optional: 30 realistic fake leads
npm run dev                   # http://localhost:3000
```

Generate API keys with `openssl rand -hex 24`.

## Tests

```bash
npm run test:unit         # pure logic (status machine, phone, cursor) — no DB needed
npm run test:integration  # full API against the database in your .env
npm run test:api          # exercise the running API without truncating data
npm test                  # everything
```

Integration tests **truncate the leads tables on every case** — run them only against a throwaway/dev database. CI (GitHub Actions) runs typecheck + unit tests + a gitleaks secret scan on every push.

The endpoint smoke test requires the API to be running (`npm run dev`) and uses `API_BASE_URL` or defaults to `http://localhost:3000`. It creates four uniquely numbered test leads and does not delete them.

## API reference

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/leads` | Create a lead (duplicate phone → returns existing lead) |
| GET | `/api/leads` | List: `?status=`, `?source=`, `?limit=1..100`, `?cursor=` |
| GET | `/api/leads/:id` | One lead, with its notes (oldest first) |
| PATCH | `/api/leads/:id` | Change status and/or append a note |
| GET | `/api/health` | Liveness + database check |

### POST /api/leads

```bash
curl -X POST https://<your-project>.vercel.app/api/leads \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{"name":"Priya Sharma","phone":"(416) 555-7788","email":"Priya@Example.com","source":"website","budget":650000,"looking_for":"3-bed detached in Brampton"}'
```

```json
{
  "data": {
    "id": "9f2c...", "name": "Priya Sharma", "phone": "+14165557788",
    "email": "priya@example.com", "source": "website", "budget": 650000,
    "looking_for": "3-bed detached in Brampton", "status": "new",
    "notes": [],
    "created_at": "2026-12-01T18:22:04.123Z", "updated_at": "2026-12-01T18:22:04.123Z"
  }
}
```

Re-submitting the same phone returns `200` with `duplicate: true` and a system note — not an error (see decisions below). Validation failures return `422`:

```json
{ "error": { "code": "INVALID_INPUT", "message": "Invalid request body",
             "details": [ { "field": "phone", "issue": "\"416-55-5\" is not a valid phone number" } ] } }
```

### GET /api/leads

```bash
curl "https://<your-project>.vercel.app/api/leads?status=contacted&limit=20" -H "x-api-key: $KEY"
```

```json
{ "data": [ { "id": "...", "name": "...", "status": "contacted", "...": "..." } ],
  "pagination": { "limit": 20, "has_more": true, "next_cursor": "WzIwMjYtMTItMDFUMTg6..." } }
```

Pass `next_cursor` back as `?cursor=` for the next page. List items omit notes (they're fetched on the detail endpoint, so lists stay light).

### GET /api/leads/:id

```json
{ "data": { "id": "...", "status": "qualified",
            "notes": [ { "id": "...", "body": "Pre-approved with RBC.", "created_at": "..." } ] } }
```

Unknown id → `404 NOT_FOUND`; malformed id (`/api/leads/123`) → `400 VALIDATION_ERROR`.

### PATCH /api/leads/:id

```bash
curl -X PATCH https://<your-project>.vercel.app/api/leads/<id> \
  -H "x-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{"status":"qualified","note":"Pre-approved with RBC."}'
```

Illegal moves return `422 INVALID_TRANSITION` with the allowed destinations:

```json
{ "error": { "code": "INVALID_TRANSITION",
             "message": "Cannot move a lead from 'qualified' to 'contacted'",
             "details": [ { "field": "status", "issue": "transition 'qualified' -> 'contacted' is not allowed",
                            "allowed": ["closed_won", "closed_lost"] } ] } }
```

### Errors (one envelope everywhere)

| HTTP | code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Malformed JSON, non-UUID id, tampered cursor, bad `limit` |
| 401 | `UNAUTHORIZED` | Missing/invalid `x-api-key` (checked before anything else — auth beats 404) |
| 404 | `NOT_FOUND` | Unknown route, unknown lead |
| 405 | `METHOD_NOT_ALLOWED` | Known path, wrong method (with `Allow` header) |
| 409 | `CONFLICT` | Lead status changed between your read and your write |
| 422 | `INVALID_INPUT` | Valid JSON, invalid values (bad phone/email/source/budget, unknown fields, empty patch) |
| 422 | `INVALID_TRANSITION` | Illegal status move |
| 500 | `INTERNAL_ERROR` | Bug on our side (logged with a request id, no internals leaked) |

## Design decisions (the four questions in the brief)

**Duplicates.** Phone is a lead's identity (the only required contact channel; email is optional). Phones are normalized to E.164 before insert, and the database has a UNIQUE constraint on that normalized value — so `(416) 555-0182`, `416.555.0182` and `+1 416 555 0182` all land on the same row, race-proof even under concurrent inserts. A re-submission returns **200 with the existing lead plus `duplicate: true`**, and appends a system note recording the channel, date and any different name. It is not an error and the original data is never overwritten: submitters are forms and ad tools that retry, and failing them would lose leads.

**Status changes.** A deliberate state machine: forward-only, `closed_won` terminal, no slide back to `new` (it would destroy history), and `closed_lost → contacted` allowed only as an explicit reopen **with a note** explaining why. Status updates are guarded by an optimistic lock (`UPDATE ... WHERE status = <the status you read>`), so two agents racing on one lead get one winner and one clean `409`, never a silent double-update.

**Errors.** One JSON envelope (`error.code` / `message` / `details`) for every failure, with the split: 400 = the request is syntactically broken, 401 = not authenticated, 404/405 = routing, 422 = well-formed but invalid values, 409 = conflict, 500 = our bug. Invalid UUIDs are caught before they reach Postgres (a raw `22P02` would otherwise surface as a 500), and 500s never leak stack traces or SQL — just a request id that matches a server-side log line.

**Pagination at scale.** Keyset (cursor) pagination, not OFFSET. `OFFSET 10000` makes Postgres read and discard 10,000 rows — page latency grows with depth — and page numbers go stale as new leads arrive (rows shift, callers see duplicates or gaps). The cursor is an opaque `base64url([created_at, id])`; the next page is a row-value comparison `(created_at, id) < (cursor)` that walks the composite index in O(log n) at any depth and stays stable under inserts. Trade-off: no "jump to page N" — fine for an agents' newest-first worklist. Timestamps are stored at millisecond precision so the JS round-trip in a cursor is exact.

## Data model

Two tables (`supabase/migrations/20261201000000_init.sql`):

- **leads** — unique normalized `phone` (UNIQUE + NANP CHECK), `source`/`status` as CHECK enums, `budget numeric(12,2)` (money is never floating point), API-set timestamps with an `updated_at` trigger.
- **lead_notes** — append-only history, FK with `ON DELETE CASCADE`.

Indexes match the three real list shapes: `(created_at DESC, id DESC)`, `(status, created_at DESC, id DESC)`, `(source, created_at DESC, id DESC)`. RLS is enabled with no policies so Supabase's anon/PostgREST role gets nothing; the API connects as the database owner over the transaction pooler (`prepare: false` — required behind PgBouncer).

## Assumptions

- **Any valid NANP (+1) number is accepted** — Canadian and US numbers aren't reliably distinguishable by area code.
- **Phone is the lead's identity**; email is optional so it can't be.
- **List responses omit notes** — notes belong to the detail view.
- **No CORS** — this is a server-to-server API; enabling it for their website later is a one-liner.
- **Reopening a closed-lost lead requires a note** — re-engagement deserves a reason in the history.
- Re-submissions never mutate the original lead; the delta is recorded as a note.

## What I'd do next

Rate limiting per API key; an OpenAPI spec + generated docs; per-agent auth with role scoping instead of one shared key; structured logging (request ids are already in place); a `/api/leads/stats` endpoint with cached counts; bulk import for the spreadsheet backfill the brief mentions.

## How I used AI

I used AI tooling (Claude) heavily and deliberately: scaffolding, first-draft tests, and as a sparring partner for the edge cases. Where it earned its keep: it flagged the `numeric`-comes-back-as-a-string trap in postgres.js, the invalid-UUID-becomes-500 trap, and the `timingSafeEqual` length-mismatch throw. Where it got things wrong and I had to correct it: an early draft compared `created_at` cursors without the `id` tiebreaker (two leads created in the same millisecond would skip a row — fixed by ordering and comparing on `(created_at, id)`); and a suggested phone regex `^\+1\d{10}$` accepted invalid NANP numbers like `+1116...` (area codes can't start with 1 — fixed to `^\+1[2-9]..[2-9]......$`, mirrored in the DB CHECK). The architectural decisions (dedupe as 200-not-409, the status machine, keyset pagination) were mine, informed by the brief.

## Deployment

See [DEPLOY.md](./DEPLOY.md) for the full step-by-step (Supabase → GitHub → Vercel, ~15 minutes).
