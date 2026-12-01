-- Leads API schema
--
-- Notes on deliberate choices:
--  * phone is UNIQUE and stored as normalized E.164, so duplicate detection is
--    enforced by the database itself and is race-proof even under concurrent inserts.
--    The CHECK regex is proper NANP structure: +1, area code and exchange cannot
--    start with 0 or 1.
--  * lead_notes is a separate append-only table: notes are history, not a column.
--  * budget is numeric(12,2) — money is never stored as floating point.
--  * Timestamps are truncated to millisecond precision so JS Date round-trips are
--    lossless and keyset pagination cursors stay exact (JS dates have ms precision).
--  * Status transitions are enforced in application code, not a DB trigger:
--    they are business rules and belong in testable code.

create extension if not exists pgcrypto;

create table leads (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 200),
  phone       text not null unique
              check (phone ~ '^\+1[2-9][0-9]{2}[2-9][0-9]{6}$'),
  email       text check (email is null or (email = lower(email) and char_length(email) <= 320)),
  source      text not null
              check (source in ('website', 'instagram', 'facebook', 'phone', 'referral')),
  budget      numeric(12, 2) check (budget is null or budget >= 0),
  looking_for text check (looking_for is null or char_length(looking_for) <= 1000),
  status      text not null default 'new'
              check (status in ('new', 'contacted', 'qualified', 'closed_won', 'closed_lost')),
  created_at  timestamptz not null default date_trunc('milliseconds', now()),
  updated_at  timestamptz not null default date_trunc('milliseconds', now())
);

create table lead_notes (
  id          uuid primary key default gen_random_uuid(),
  lead_id     uuid not null references leads(id) on delete cascade,
  body        text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at  timestamptz not null default date_trunc('milliseconds', now())
);

-- Keyset pagination walks these indexes; each one matches a real list shape
-- (unfiltered / filtered by status / filtered by source).
create index leads_page_idx        on leads (created_at desc, id desc);
create index leads_status_page_idx on leads (status, created_at desc, id desc);
create index leads_source_page_idx on leads (source, created_at desc, id desc);
create index lead_notes_lead_idx   on lead_notes (lead_id, created_at);

-- Keep updated_at current on every update; app code never sets it manually.
create function set_updated_at() returns trigger
  language plpgsql as
$$
begin
  new.updated_at = date_trunc('milliseconds', now());
  return new;
end;
$$;

create trigger leads_touch before update on leads
  for each row execute function set_updated_at();

-- Defense in depth: RLS is enabled with NO policies, so the anon / PostgREST role
-- that ships with every Supabase project cannot read or write these tables.
-- This API connects as the database owner over the connection pooler, which
-- bypasses RLS.
alter table leads      enable row level security;
alter table lead_notes enable row level security;
