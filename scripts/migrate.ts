// Tiny dependency-free migration runner.
// Runs every .sql file in supabase/migrations (sorted by filename) that has not
// been applied yet. Each file runs inside its own transaction and is recorded in
// the _migrations table on success.
//
// Always runs on DIRECT_URL (the direct connection, port 5432) — DDL is
// unreliable over Supabase's transaction pooler.
import 'dotenv/config';
import postgres from 'postgres';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const directUrl = process.env.DIRECT_URL;
if (!directUrl) {
  console.error(
    'Missing DIRECT_URL — set it in .env (see .env.example). ' +
      'Migrations must run on the direct connection, not the pooler.'
  );
  process.exit(1);
}

const sql = postgres(directUrl, { prepare: false, max: 1 });
const migrationsDir = join(process.cwd(), 'supabase', 'migrations');

await sql`create table if not exists _migrations (
  name       text primary key,
  applied_at timestamptz not null default now()
)`;

const applied = new Set<string>(
  (await sql<{ name: string }[]>`select name from _migrations`).map((row) => row.name)
);

const files = readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort();

let ran = 0;
for (const file of files) {
  if (applied.has(file)) continue;
  const content = readFileSync(join(migrationsDir, file), 'utf8');
  await sql.begin(async (tx) => {
    await tx.unsafe(content);
    await tx`insert into _migrations (name) values (${file})`;
  });
  console.log(`applied: ${file}`);
  ran += 1;
}

if (ran === 0) console.log('database already up to date');
await sql.end();
