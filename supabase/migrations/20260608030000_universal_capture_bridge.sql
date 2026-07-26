alter table public.runs
  add column if not exists capture_source text,
  add column if not exists external_session_id text,
  add column if not exists parent_external_session_id text,
  add column if not exists parent_run_id text references public.runs(id) on delete set null,
  add column if not exists source_path text,
  add column if not exists working_directory text,
  add column if not exists historical boolean not null default false;

alter table public.turns
  add column if not exists capture_source text,
  add column if not exists capture_session_id text,
  add column if not exists external_session_id text,
  add column if not exists external_message_id text,
  add column if not exists parent_external_message_id text,
  add column if not exists source_path text,
  add column if not exists source_hash text,
  add column if not exists historical boolean not null default false,
  add column if not exists attachments jsonb not null default '[]'::jsonb;

alter table public.tasks
  add column if not exists source_turn_id text references public.turns(id) on delete set null,
  add column if not exists source_run_id text references public.runs(id) on delete set null,
  add column if not exists confidence numeric(5, 4),
  add column if not exists inference_reason text,
  add column if not exists sensitive boolean not null default false,
  add column if not exists historical boolean not null default false;

create table public.capture_sources (
  id text primary key,
  name text not null,
  kind text not null default 'local',
  enabled boolean not null default true,
  status text not null default 'unknown',
  error text,
  health jsonb not null default '{}'::jsonb,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.capture_sessions (
  id text primary key,
  source text not null references public.capture_sources(id) on delete cascade,
  external_session_id text not null,
  parent_external_session_id text,
  parent_capture_session_id text references public.capture_sessions(id) on delete set null,
  project_id text not null references public.projects(id) on delete cascade,
  assigned_project_id text references public.projects(id) on delete set null,
  assigned_by text,
  assigned_at timestamptz,
  run_id text not null references public.runs(id) on delete cascade,
  title text not null default '',
  cwd text not null default '',
  source_path text not null default '',
  model text not null default '',
  agent text not null default '',
  status text not null default 'active',
  historical boolean not null default false,
  last_message_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source, external_session_id, project_id)
);

alter table public.turns
  add constraint turns_capture_session_fk
  foreign key (capture_session_id)
  references public.capture_sessions(id) on delete set null;

create table public.capture_cursors (
  id text primary key,
  source text not null unique,
  last_scan_at timestamptz,
  initial_complete boolean not null default false,
  last_batch_count integer not null default 0,
  last_turn_count integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.capture_requests (
  id text primary key,
  source text,
  external_session_id text,
  action text not null check (action in ('scan', 'backfill')),
  status text not null check (
    status in ('pending', 'running', 'completed', 'failed')
  ),
  hint jsonb not null default '{}'::jsonb,
  requested_by text,
  started_at timestamptz,
  completed_at timestamptz,
  result jsonb,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index turns_capture_external_message_idx
  on public.turns (capture_source, external_session_id, external_message_id)
  where capture_source is not null and external_message_id is not null;
create index capture_sessions_project_updated_idx
  on public.capture_sessions (project_id, updated_at desc);
create index capture_sessions_parent_idx
  on public.capture_sessions (parent_capture_session_id);
create index capture_requests_status_idx
  on public.capture_requests (status, created_at);

alter table public.capture_sources enable row level security;
alter table public.capture_sessions enable row level security;
alter table public.capture_cursors enable row level security;
alter table public.capture_requests enable row level security;

create policy capture_sessions_member_read on public.capture_sessions
for select to authenticated
using (brain_private.has_project_role(project_id, 'viewer'));

create policy capture_sessions_contributor_update on public.capture_sessions
for update to authenticated
using (brain_private.has_project_role(project_id, 'contributor'))
with check (brain_private.has_project_role(project_id, 'contributor'));

grant select, update on table public.capture_sessions to authenticated;
grant all on table public.capture_sources to service_role;
grant all on table public.capture_sessions to service_role;
grant all on table public.capture_cursors to service_role;
grant all on table public.capture_requests to service_role;

alter publication supabase_realtime add table public.capture_sessions;
