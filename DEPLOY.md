# Deploy guide — from this folder to a live URL in ~15 minutes

Three free accounts are needed: GitHub, Supabase, Vercel. Nothing here costs money.

## 1. Supabase (database)

1. Create a project at supabase.com (free tier). Region: **Toronto (ca-central-1)**.
2. Save the database password you choose.
3. Project Settings → Database → Connection string:
   - Copy the **Transaction pooler** URL (port `6543`) → this is your `DATABASE_URL`.
   - Copy the **Direct connection** URL (port `5432`) → this is your `DIRECT_URL`.
   - URL-encode the password in both if it has special characters.

## 2. Local setup + create the tables

```bash
npm install
cp .env.example .env        # fill in DATABASE_URL, DIRECT_URL and API_KEYS
openssl rand -hex 24        # run twice: one key for you, one for the reviewers
npm run migrate             # creates tables, constraints, indexes in Supabase
npm run seed                # optional: 30 demo leads
npm test                    # integration tests wipe the leads tables — re-seed after
```

## 3. GitHub (public repo, committed in logical stages)

```bash
git init -b main

# Stage 1 — scaffold
git add package.json package-lock.json tsconfig.json .gitignore .env.example index.ts \
        vitest.config.ts src/application.ts src/config src/domain/lead.ts src/domain/errors.ts \
        src/routes/health.routes.ts
git commit -m "chore: scaffold express + typescript project"

# Stage 2 — auth, errors, db client
git add src/middleware src/db/client.ts tests/helpers.ts tests/integration/auth.test.ts
git commit -m "feat: api key auth, error envelope, health route"

# Stage 3 — database schema + migration runner
git add supabase scripts/migrate.ts
git commit -m "feat: database schema and migration runner"

# Stage 4 — POST /api/leads
git add src/validation/phone.ts src/validation/lead.schemas.ts src/db/leads.repo.ts \
        src/services src/controllers src/routes/leads.routes.ts \
        tests/unit/phone.test.ts tests/integration/create-lead.test.ts
git commit -m "feat: POST /api/leads with validation, normalization and dedupe"

# Stage 5 — read paths
git add src/validation/cursor.ts tests/unit/cursor.test.ts \
        tests/integration/list-leads.test.ts tests/integration/get-lead.test.ts
git commit -m "feat: list with filters + keyset pagination, get by id"

# Stage 6 — update path
git add src/domain/status-machine.ts tests/unit/status-machine.test.ts \
        tests/integration/update-lead.test.ts
git commit -m "feat: PATCH with status transitions, notes and conflict guard"

# Stage 7 — docs, seed, CI
git add README.md DEPLOY.md scripts/seed.ts .github
git commit -m "docs: readme, seed data, CI and keep-alive"

# Before the first push — verify no secrets are being committed:
grep -rn "postgres://" --include="*.ts" --include="*.json" . | grep -v node_modules || echo "clean"
git log --oneline   # 7 logical commits, not one dump

# Create the PUBLIC repo on github.com first, then:
git remote add origin git@github.com:<your-username>/leads-api.git
git push -u origin main
```

The gitleaks job in CI scans the full history on every push as a second safety net.

## 4. Vercel (hosting)

1. vercel.com → Add New → Project → import the `leads-api` repo.
2. Framework preset: Express (auto-detected; if not, "Other"). `vercel.json` runs `npm run build` during deployment.
3. Environment Variables (Production + Preview):
   - `DATABASE_URL` — the transaction pooler URL
   - `API_KEYS` — `your_key,reviewer_key` (comma-separated)
   - `NODE_ENV` — `production`
4. Deploy. You get `https://leads-api-<something>.vercel.app`.

## 5. Verify it live (the same calls go in your video)

```bash
BASE=https://<your-project>.vercel.app
KEY=<your key>

# 1. Health
curl -s $BASE/api/health -H "x-api-key: $KEY"

# 2. Create a lead (201)
curl -s -X POST $BASE/api/leads -H "x-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{"name":"Priya Sharma","phone":"(416) 555-7788","source":"website","budget":650000,"looking_for":"3-bed detached in Brampton"}'

# 3. Duplicate — same phone, different format (200 + duplicate: true + auto note)
curl -s -X POST $BASE/api/leads -H "x-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{"name":"Priya Sharma","phone":"416.555.7788","source":"instagram"}'

# 4. List (then follow next_cursor for page 2)
curl -s "$BASE/api/leads?limit=5" -H "x-api-key: $KEY"

# 5. Get one / update one
curl -s $BASE/api/leads/<id> -H "x-api-key: $KEY"
curl -s -X PATCH $BASE/api/leads/<id> -H "x-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{"status":"contacted","note":"Left a voicemail."}'

# Deliberate failures (use two of these in the video):
curl -s $BASE/api/leads                       # 401 — no key
curl -s $BASE/api/leads -H "x-api-key: $KEY" -G --data-urlencode "source=tiktok"   # 422 — bad filter
curl -s -X POST $BASE/api/leads -H "x-api-key: $KEY" -H "Content-Type: application/json" \
  -d '{"name":"X","phone":"123","source":"website"}'                                # 422 — bad phone
curl -s $BASE/api/leads/123 -H "x-api-key: $KEY"   # 400 — malformed uuid
```

## 6. Keep it alive (required: live for at least 1 week)

Supabase pauses free projects after ~1 week of DB inactivity. The repo ships with
`.github/workflows/keep-alive.yml` — add two repo secrets so it can run:

- `HEALTH_URL` = `https://<your-project>.vercel.app/api/health`
- `KEEPALIVE_KEY` = any one of your API keys

Also update the `Live API` line at the top of README.md with the real URL, commit, push.

## 7. Submission checklist

- [ ] Repo public, 7 logical commits, gitleaks job green
- [ ] Live URL answers all five endpoints (block above)
- [ ] README shows the real live URL
- [ ] One reviewer API key ready to send
- [ ] Video recorded (5–10 min, camera on)
- [ ] Email sent to yash@wngsolutions.tech, subject `Task 1 – Shiva Swamy Shankar Reddy`
