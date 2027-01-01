/** Idempotent schema. Applied automatically to the local database and by `npm run db:migrate` elsewhere. */
export const SCHEMA = `
create table if not exists accounts (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  created_at timestamptz not null
);
create table if not exists login_codes (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  code_hash text not null,
  created_at timestamptz not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  closed_at timestamptz
);
create index if not exists login_codes_email on login_codes(email, created_at desc);
create table if not exists sessions (
  token_hash text primary key,
  account_id uuid not null references accounts(id) on delete cascade,
  created_at timestamptz not null,
  expires_at timestamptz not null
);
alter table sessions add column if not exists confirmed_at timestamptz;
alter table sessions add column if not exists seen_at timestamptz;
create table if not exists job_runs (name text primary key, finished_at timestamptz not null);
create table if not exists rate_limits (
  key text not null, bucket timestamptz not null, count int not null,
  primary key (key, bucket)
);
create table if not exists teams (
  id uuid primary key default gen_random_uuid(),
  public_id text not null unique,
  name text not null,
  zone text not null,
  owner_id uuid references accounts(id) on delete set null,
  status text not null default 'active' check (status in ('active','closed')),
  created_at timestamptz not null,
  next_target int check (next_target > 0),
  next_target_week date
);
create table if not exists memberships (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams(id) on delete cascade,
  account_id uuid not null references accounts(id) on delete cascade,
  role text not null default 'member' check (role in ('member','captain')),
  nickname text not null,
  name_norm text not null,
  visible boolean not null default false,
  preferred_level int not null default 1 check (preferred_level between 1 and 3),
  joined_at timestamptz not null,
  left_at timestamptz,
  left_reason text check (left_reason in ('left','removed'))
);
create unique index if not exists membership_active on memberships(team_id, account_id) where left_at is null;
create unique index if not exists membership_name on memberships(team_id, name_norm) where left_at is null;
create unique index if not exists membership_captain on memberships(team_id) where left_at is null and role = 'captain';
alter table memberships add column if not exists prefer text check (prefer in ('no_floor','seated'));
alter table memberships add column if not exists celebrate boolean not null default true;
alter table memberships add column if not exists cheerable boolean not null default true;
create table if not exists rest_days (
  team_id uuid not null references teams(id) on delete cascade,
  account_id uuid not null references accounts(id) on delete cascade,
  from_day date not null, weekday int check (weekday between 1 and 7),
  primary key (team_id, account_id, from_day)
);
create table if not exists cheers (
  team_id uuid not null references teams(id) on delete cascade,
  day date not null,
  from_account uuid not null references accounts(id) on delete cascade,
  to_account uuid not null references accounts(id) on delete cascade,
  created_at timestamptz not null,
  primary key (team_id, day, to_account, from_account)
);
create table if not exists invitations (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams(id) on delete cascade,
  token_digest text not null unique,
  created_by uuid references accounts(id) on delete set null,
  created_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create table if not exists content_reviews (
  card_id text not null, version int not null, content_hash text not null,
  status text not null check (status in ('approved','withdrawn')),
  reviewer text not null, note text, reviewed_at timestamptz not null,
  primary key (card_id, version, content_hash)
);
create table if not exists daily_challenges (
  team_id uuid not null references teams(id) on delete cascade,
  day date not null,
  state text not null check (state in ('active','rest_day','withdrawn')),
  card_id text, identity text, signature text, family text, effort text, version text not null,
  mains jsonb not null default '[]',
  snapshot jsonb,
  preview boolean not null default false,
  fallback text,
  selected_at timestamptz not null,
  primary key (team_id, day)
);
create table if not exists daily_results (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams(id) on delete cascade,
  account_id uuid not null references accounts(id) on delete cascade,
  day date not null,
  state text not null check (state in ('complete','rest','partial','undone')),
  level int,
  items jsonb not null default '[]',
  completed_at timestamptz,
  revision int not null default 0,
  updated_at timestamptz not null,
  unique (team_id, account_id, day)
);
create index if not exists results_team_day on daily_results(team_id, day) where state = 'complete';
create table if not exists submission_keys (
  key text not null,
  account_id uuid not null references accounts(id) on delete cascade,
  team_id uuid not null references teams(id) on delete cascade,
  day date not null,
  created_at timestamptz not null,
  primary key (account_id, key)
);
create table if not exists anonymous_credits (
  team_id uuid not null references teams(id) on delete cascade,
  day date not null, count int not null,
  primary key (team_id, day)
);
create table if not exists weekly_goals (
  team_id uuid not null references teams(id) on delete cascade,
  monday date not null, -- first day of the week, which has been a Sunday since weeks moved from Monday
  target int not null, member_count int not null, fixed boolean not null default false,
  primary key (team_id, monday)
);
update weekly_goals g set monday = monday - 1 where extract(isodow from monday) = 1
  and not exists (select 1 from weekly_goals o where o.team_id = g.team_id and o.monday = g.monday - 1);
update teams set next_target_week = next_target_week - 1 where extract(isodow from next_target_week) = 1;
create table if not exists reminders (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams(id) on delete cascade,
  account_id uuid not null references accounts(id) on delete cascade,
  purpose text not null check (purpose in ('captain','personal')),
  enabled boolean not null,
  days jsonb not null,
  time text not null,
  zone text not null,
  effective_from timestamptz not null,
  unsubscribed_at timestamptz,
  unique (team_id, account_id, purpose)
);
create table if not exists delivery_log (
  team_id uuid not null references teams(id) on delete cascade,
  account_id uuid not null references accounts(id) on delete cascade,
  purpose text not null,
  day date not null,
  status text not null check (status in ('pending','sent','failed','skipped')),
  reason text,
  attempts int not null default 0,
  retry_at timestamptz,
  updated_at timestamptz not null,
  primary key (team_id, account_id, purpose, day)
);
create table if not exists whatsapp_shares (
  team_id uuid not null references teams(id) on delete cascade,
  day date not null,
  marked_by uuid references accounts(id) on delete set null,
  marked_at timestamptz not null,
  times int not null default 1,
  primary key (team_id, day)
);
create table if not exists operator_alerts (
  id uuid primary key default gen_random_uuid(),
  kind text not null, detail text not null, unique_key text not null unique,
  created_at timestamptz not null, emailed_at timestamptz
);
`;
