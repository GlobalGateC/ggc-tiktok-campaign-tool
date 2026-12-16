-- GGC TikTok Campaign Tool: initial schema (Phase 1)
-- Run once in the Supabase SQL editor of the `ggc-tiktok` project.
-- Safe to read: it only creates this tool's own tables, rules and one function.
-- Safe to run twice: everything uses "if not exists" or "or replace".

-- ---------------------------------------------------------------- people
create table if not exists team_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('admin', 'approver')),
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------- campaigns
create table if not exists campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text not null,
  status text not null default 'draft' check (status in ('draft', 'live', 'finished')),
  countries text[] not null check (cardinality(countries) >= 1),
  budget_usd numeric(10, 2) not null check (budget_usd > 0),
  objective text not null check (objective in ('awareness', 'traffic', 'leads', 'consultations')),
  audience text not null,
  languages text[] not null default '{en,es}' check (languages <@ array['en', 'es'] and cardinality(languages) >= 1),
  ended_at timestamptz,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);

create table if not exists topics (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns (id) on delete cascade,
  title text not null,
  angle text not null,
  why_now text not null,
  picked boolean not null default false,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------- videos
-- One row per topic per language. status: working (being made), waiting (made, waiting for a decision),
-- approved, rejected, failed. Only approved videos can be downloaded (enforced in the server code).
create table if not exists videos (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns (id) on delete cascade,
  topic_id uuid not null references topics (id) on delete cascade,
  language text not null check (language in ('en', 'es')),
  status text not null default 'working' check (status in ('working', 'waiting', 'approved', 'rejected', 'failed')),
  script jsonb,
  caption text,
  hashtags text[] not null default '{}',
  file_path text,
  srt_path text,
  subtitles_burned boolean,
  reject_reason text,
  fail_reason text,
  approved_by uuid references auth.users (id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (topic_id, language)
);

-- ------------------------------------------------------------------- jobs
-- One job per topic: picture, then clips, then render. `state` holds what the runner needs between runs
-- (picture paths, Higgsfield request ids and idempotency keys).
create table if not exists jobs (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null unique references topics (id) on delete cascade,
  step text not null default 'picture' check (step in ('picture', 'clips', 'render')),
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  attempts int not null default 0,
  state jsonb not null default '{}',
  spent_usd numeric(10, 3) not null default 0,
  locked_at timestamptz,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists settings (
  key text primary key,
  value jsonb not null
);

insert into settings (key, value) values
  ('retention_days', '30'),
  ('campaign_cap_usd', '150'),
  ('brand_guide', '""')
on conflict (key) do nothing;

-- ------------------------------------------------------ row-level security
-- Nobody reads anything unless they are a signed-in team member. All writes go through the server
-- with the secret key (which bypasses these rules), so there are deliberately no write policies.
alter table team_members enable row level security;
alter table campaigns enable row level security;
alter table topics enable row level security;
alter table videos enable row level security;
alter table jobs enable row level security;
alter table settings enable row level security;

create or replace function is_team_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_members where user_id = auth.uid())
$$;

drop policy if exists "team reads own membership" on team_members;
create policy "team reads own membership" on team_members for select to authenticated using (user_id = auth.uid());

drop policy if exists "team reads campaigns" on campaigns;
create policy "team reads campaigns" on campaigns for select to authenticated using (is_team_member());

drop policy if exists "team reads topics" on topics;
create policy "team reads topics" on topics for select to authenticated using (is_team_member());

drop policy if exists "team reads videos" on videos;
create policy "team reads videos" on videos for select to authenticated using (is_team_member());

drop policy if exists "team reads jobs" on jobs;
create policy "team reads jobs" on jobs for select to authenticated using (is_team_member());

drop policy if exists "team reads settings" on settings;
create policy "team reads settings" on settings for select to authenticated using (is_team_member());

-- --------------------------------------------------------- claiming a job
-- Takes the oldest queued job (or one whose runner died more than `stale_after` ago) and marks it running.
-- `for update skip locked` guarantees two runs at the same moment never receive the same job.
create or replace function claim_next_job(stale_after interval default interval '10 minutes')
returns setof jobs
language sql security definer set search_path = public as $$
  update jobs
     set status = 'running', locked_at = now(), updated_at = now()
   where id = (
     select id from jobs
      where status = 'queued' or (status = 'running' and locked_at < now() - stale_after)
      order by created_at
      limit 1
      for update skip locked
   )
  returning *;
$$;

revoke execute on function claim_next_job(interval) from public, anon, authenticated;
grant execute on function claim_next_job(interval) to service_role;

-- ------------------------------------------------------------- privileges
-- New Supabase projects do not give the API roles access to new tables automatically.
-- The server (service_role) can do everything. Signed-in team members can only read,
-- and the row-level security rules above still decide which rows. Signed-out visitors get nothing.
grant usage on schema public to service_role, authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant select on all tables in schema public to authenticated;
alter default privileges in schema public grant all on tables to service_role;
