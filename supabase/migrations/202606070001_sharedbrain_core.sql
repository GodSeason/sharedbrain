create extension if not exists vector with schema extensions;
create extension if not exists pgmq with schema pgmq;
create extension if not exists pgcrypto with schema extensions;

create schema if not exists brain_private;
revoke all on schema brain_private from public, anon, authenticated;

create table public.projects (
  id text primary key,
  name text not null,
  classification text not null default 'internal',
  status text not null default 'active',
  working_directory text,
  context_directory text,
  budget_per_run_usd numeric(12, 4) not null default 10,
  budget_per_day_usd numeric(12, 4) not null default 50,
  allowed_providers text[] not null default array['litellm']::text[],
  allowed_models text[] not null default array[]::text[],
  policy jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.projects (
  id, name, classification, status, budget_per_run_usd, budget_per_day_usd
) values (
  'shared', 'Shared reusable knowledge', 'shared', 'active', 0, 0
) on conflict (id) do nothing;

create table public.project_memberships (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('viewer', 'contributor', 'maintainer', 'owner')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, user_id)
);

create table public.tasks (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  parent_id text references public.tasks(id) on delete set null,
  title text not null,
  description text not null default '',
  status text not null default 'ready',
  priority text not null default 'normal',
  assigned_agent text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.runs (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  task_id text references public.tasks(id) on delete set null,
  status text not null,
  agent text not null,
  model text not null,
  author_id uuid references auth.users(id) on delete set null,
  prompt text not null,
  classification text not null default 'internal',
  worker_id text,
  codex_thread_id text,
  result_turn_id text,
  error text,
  started_at timestamptz,
  completed_at timestamptz,
  failed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.turns (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  run_id text not null references public.runs(id) on delete cascade,
  sequence integer not null,
  role text not null check (role in ('user', 'agent', 'tool', 'system')),
  agent text,
  model text,
  author_id uuid references auth.users(id) on delete set null,
  content text not null,
  execution_summary text,
  classification text not null default 'internal',
  fact_status text not null default 'confirmed',
  status text not null default 'completed',
  sources jsonb not null default '[]'::jsonb,
  usage jsonb not null default '{}'::jsonb,
  archive_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (run_id, sequence)
);

alter table public.runs
  add constraint runs_result_turn_fk
  foreign key (result_turn_id) references public.turns(id) on delete set null;

create table public.knowledge_items (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  source_project_id text references public.projects(id) on delete set null,
  source_run_id text references public.runs(id) on delete set null,
  title text not null,
  content text not null,
  fact_status text not null default 'confirmed',
  classification text not null default 'internal',
  validation jsonb not null default '[]'::jsonb,
  limitations jsonb not null default '[]'::jsonb,
  curated_by uuid references auth.users(id) on delete set null,
  archive_path text,
  embedding extensions.vector(1536),
  embedding_model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.artifacts (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  run_id text references public.runs(id) on delete set null,
  kind text not null,
  path text not null,
  sha256 text,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.approvals (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  action text not null,
  requested_by uuid references auth.users(id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending',
  decided_by uuid references auth.users(id) on delete set null,
  decision_reason text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.deployments (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  environment text not null,
  release text not null,
  health_url text not null,
  rollback_command text not null,
  status text not null,
  requested_by uuid references auth.users(id) on delete set null,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.kill_switches (
  id text primary key,
  scope text not null check (scope in ('global', 'project', 'agent')),
  project_id text references public.projects(id) on delete cascade,
  agent text,
  enabled boolean not null default true,
  reason text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.usage_daily (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  day date not null,
  provider text not null,
  model text not null,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, day, provider, model)
);

create index memberships_user_project_idx
  on public.project_memberships (user_id, project_id);
create index tasks_project_status_idx on public.tasks (project_id, status);
create index runs_project_created_idx on public.runs (project_id, created_at desc);
create index turns_run_sequence_idx on public.turns (run_id, sequence);
create index knowledge_project_created_idx
  on public.knowledge_items (project_id, created_at desc);
create index knowledge_embedding_hnsw_idx
  on public.knowledge_items
  using hnsw (embedding vector_cosine_ops)
  where embedding is not null;
create index approvals_project_status_idx
  on public.approvals (project_id, status);
create index kill_switch_lookup_idx
  on public.kill_switches (scope, project_id, agent)
  where enabled;

create or replace function brain_private.project_role(target_project text)
returns text
language sql
stable
security invoker
set search_path = public
as $$
  select role
  from public.project_memberships
  where project_id = target_project
    and user_id = (select auth.uid())
  limit 1
$$;

create or replace function brain_private.has_project_role(
  target_project text,
  minimum_role text
)
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(
    (
      select case role
        when 'viewer' then 1
        when 'contributor' then 2
        when 'maintainer' then 3
        when 'owner' then 4
        else 0
      end
      from public.project_memberships
      where project_id = target_project
        and user_id = (select auth.uid())
      limit 1
    ),
    0
  ) >= case minimum_role
    when 'viewer' then 1
    when 'contributor' then 2
    when 'maintainer' then 3
    when 'owner' then 4
    else 99
  end
$$;

grant usage on schema brain_private to authenticated;
grant execute on function brain_private.project_role(text) to authenticated;
grant execute on function brain_private.has_project_role(text, text) to authenticated;

alter table public.projects enable row level security;
alter table public.project_memberships enable row level security;
alter table public.tasks enable row level security;
alter table public.runs enable row level security;
alter table public.turns enable row level security;
alter table public.knowledge_items enable row level security;
alter table public.artifacts enable row level security;
alter table public.approvals enable row level security;
alter table public.deployments enable row level security;
alter table public.kill_switches enable row level security;
alter table public.usage_daily enable row level security;

create policy projects_select_member on public.projects
for select to authenticated
using (brain_private.has_project_role(id, 'viewer'));

create policy memberships_select_self on public.project_memberships
for select to authenticated
using (user_id = (select auth.uid()));

create policy tasks_member_all on public.tasks
for all to authenticated
using (brain_private.has_project_role(project_id, 'viewer'))
with check (brain_private.has_project_role(project_id, 'contributor'));

create policy runs_member_all on public.runs
for all to authenticated
using (brain_private.has_project_role(project_id, 'viewer'))
with check (brain_private.has_project_role(project_id, 'contributor'));

create policy turns_member_all on public.turns
for all to authenticated
using (brain_private.has_project_role(project_id, 'viewer'))
with check (brain_private.has_project_role(project_id, 'contributor'));

create policy knowledge_member_read on public.knowledge_items
for select to authenticated
using (
  project_id = 'shared'
  or brain_private.has_project_role(project_id, 'viewer')
);

create policy knowledge_member_write on public.knowledge_items
for insert to authenticated
with check (
  project_id <> 'shared'
  and brain_private.has_project_role(project_id, 'contributor')
);

create policy artifacts_member_all on public.artifacts
for all to authenticated
using (brain_private.has_project_role(project_id, 'viewer'))
with check (brain_private.has_project_role(project_id, 'contributor'));

create policy approvals_member_read on public.approvals
for select to authenticated
using (brain_private.has_project_role(project_id, 'viewer'));

create policy approvals_owner_update on public.approvals
for update to authenticated
using (brain_private.has_project_role(project_id, 'owner'))
with check (brain_private.has_project_role(project_id, 'owner'));

create policy deployments_member_read on public.deployments
for select to authenticated
using (brain_private.has_project_role(project_id, 'viewer'));

create policy kill_switches_member_read on public.kill_switches
for select to authenticated
using (
  scope <> 'global'
  and brain_private.has_project_role(project_id, 'viewer')
);

create policy usage_member_read on public.usage_daily
for select to authenticated
using (brain_private.has_project_role(project_id, 'viewer'));

grant select on public.projects, public.project_memberships, public.tasks,
  public.runs, public.turns, public.knowledge_items, public.artifacts,
  public.approvals, public.deployments, public.kill_switches,
  public.usage_daily to authenticated;
grant insert, update on public.tasks, public.runs, public.turns,
  public.knowledge_items, public.artifacts to authenticated;
grant update on public.approvals to authenticated;

select pgmq.create('sharedbrain_jobs');

create table brain_private.job_state (
  job_id text primary key,
  msg_id bigint unique,
  project_id text not null,
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  idempotency_key text,
  status text not null default 'queued',
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  lease_owner text,
  heartbeat_at timestamptz,
  result jsonb,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index job_idempotency_active_idx
  on brain_private.job_state (idempotency_key)
  where idempotency_key is not null and status not in ('dead', 'cancelled');

create or replace function brain_private.enqueue_job(job jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, brain_private, pgmq
as $$
declare
  existing brain_private.job_state;
  new_job_id text := coalesce(job->>'id', 'job_' || replace(gen_random_uuid()::text, '-', ''));
  new_msg_id bigint;
begin
  if job->>'idempotency_key' is not null then
    select * into existing
    from brain_private.job_state
    where idempotency_key = job->>'idempotency_key'
      and status not in ('dead', 'cancelled')
    limit 1;
    if found then return to_jsonb(existing); end if;
  end if;

  select pgmq.send(
    'sharedbrain_jobs',
    jsonb_build_object('job_id', new_job_id),
    0
  ) into new_msg_id;

  insert into brain_private.job_state (
    job_id, msg_id, project_id, type, payload, idempotency_key, max_attempts
  ) values (
    new_job_id,
    new_msg_id,
    job->>'project_id',
    job->>'type',
    coalesce(job->'payload', '{}'::jsonb),
    job->>'idempotency_key',
    coalesce((job->>'max_attempts')::integer, 3)
  ) returning * into existing;
  return to_jsonb(existing) || jsonb_build_object('id', existing.job_id);
end
$$;

create or replace function brain_private.lease_job(
  worker_id text,
  visibility_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, brain_private, pgmq
as $$
declare
  message record;
  leased brain_private.job_state;
begin
  select * into message
  from pgmq.read('sharedbrain_jobs', visibility_seconds, 1)
  limit 1;
  if not found then return null; end if;

  update brain_private.job_state
  set status = 'leased',
      attempts = attempts + 1,
      lease_owner = worker_id,
      heartbeat_at = now(),
      updated_at = now()
  where job_id = message.message->>'job_id'
  returning * into leased;

  return to_jsonb(leased)
    || jsonb_build_object('id', leased.job_id, 'pgmq_msg_id', message.msg_id);
end
$$;

create or replace function brain_private.heartbeat_job(
  p_job_id text,
  p_worker_id text,
  p_visibility_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, brain_private, pgmq
as $$
declare
  updated brain_private.job_state;
begin
  update brain_private.job_state
  set heartbeat_at = now(), updated_at = now()
  where job_state.job_id = p_job_id
    and lease_owner = p_worker_id
    and status = 'leased'
  returning * into updated;
  if not found then raise exception 'invalid job lease'; end if;
  return to_jsonb(updated) || jsonb_build_object('id', updated.job_id);
end
$$;

create or replace function brain_private.complete_job(
  p_job_id text,
  p_worker_id text,
  p_result jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, brain_private, pgmq
as $$
declare
  completed brain_private.job_state;
begin
  update brain_private.job_state
  set status = 'completed',
      result = p_result,
      lease_owner = null,
      updated_at = now()
  where job_state.job_id = p_job_id
    and lease_owner = p_worker_id
  returning * into completed;
  if not found then raise exception 'invalid job lease'; end if;
  perform pgmq.archive('sharedbrain_jobs', completed.msg_id);
  return to_jsonb(completed) || jsonb_build_object('id', completed.job_id);
end
$$;

create or replace function brain_private.fail_job(
  p_job_id text,
  p_worker_id text,
  p_error_message text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, brain_private, pgmq
as $$
declare
  failed brain_private.job_state;
  is_dead boolean;
  new_msg_id bigint;
begin
  select attempts >= max_attempts into is_dead
  from brain_private.job_state
  where job_state.job_id = p_job_id
    and lease_owner = p_worker_id;
  if not found then raise exception 'invalid job lease'; end if;

  update brain_private.job_state
  set status = case when is_dead then 'dead' else 'queued' end,
      last_error = p_error_message,
      lease_owner = null,
      updated_at = now()
  where job_state.job_id = p_job_id
  returning * into failed;

  perform pgmq.archive('sharedbrain_jobs', failed.msg_id);
  if not is_dead then
    select pgmq.send(
      'sharedbrain_jobs',
      jsonb_build_object('job_id', failed.job_id),
      least(60, power(2, failed.attempts)::integer)
    ) into new_msg_id;
    update brain_private.job_state set msg_id = new_msg_id
    where job_state.job_id = failed.job_id
    returning * into failed;
  end if;
  return to_jsonb(failed) || jsonb_build_object('id', failed.job_id);
end
$$;

create or replace function public.brain_enqueue_job(job jsonb)
returns jsonb language sql security invoker
set search_path = pg_catalog, brain_private
as $$ select brain_private.enqueue_job(job) $$;

create or replace function public.brain_lease_job(
  worker_id text,
  visibility_seconds integer
)
returns jsonb language sql security invoker
set search_path = pg_catalog, brain_private
as $$ select brain_private.lease_job(worker_id, visibility_seconds) $$;

create or replace function public.brain_heartbeat_job(
  job_id text,
  worker_id text,
  visibility_seconds integer
)
returns jsonb language sql security invoker
set search_path = pg_catalog, brain_private
as $$ select brain_private.heartbeat_job(job_id, worker_id, visibility_seconds) $$;

create or replace function public.brain_complete_job(
  job_id text,
  worker_id text,
  result jsonb
)
returns jsonb language sql security invoker
set search_path = pg_catalog, brain_private
as $$ select brain_private.complete_job(job_id, worker_id, result) $$;

create or replace function public.brain_fail_job(
  job_id text,
  worker_id text,
  error_message text
)
returns jsonb language sql security invoker
set search_path = pg_catalog, brain_private
as $$ select brain_private.fail_job(job_id, worker_id, error_message) $$;

revoke all on function public.brain_enqueue_job(jsonb) from public, anon, authenticated;
revoke all on function public.brain_lease_job(text, integer) from public, anon, authenticated;
revoke all on function public.brain_heartbeat_job(text, text, integer) from public, anon, authenticated;
revoke all on function public.brain_complete_job(text, text, jsonb) from public, anon, authenticated;
revoke all on function public.brain_fail_job(text, text, text) from public, anon, authenticated;
grant execute on function public.brain_enqueue_job(jsonb) to service_role;
grant execute on function public.brain_lease_job(text, integer) to service_role;
grant execute on function public.brain_heartbeat_job(text, text, integer) to service_role;
grant execute on function public.brain_complete_job(text, text, jsonb) to service_role;
grant execute on function public.brain_fail_job(text, text, text) to service_role;

create or replace function public.search_project_knowledge(
  target_project text,
  query_embedding extensions.vector(1536),
  match_count integer default 20,
  include_shared boolean default true
)
returns table (
  id text,
  project_id text,
  title text,
  content text,
  similarity double precision,
  source_project_id text,
  source_run_id text
)
language sql
stable
security invoker
set search_path = pg_catalog, public, extensions, brain_private
as $$
  select
    knowledge_items.id,
    knowledge_items.project_id,
    knowledge_items.title,
    knowledge_items.content,
    1 - (knowledge_items.embedding <=> query_embedding) as similarity,
    knowledge_items.source_project_id,
    knowledge_items.source_run_id
  from public.knowledge_items
  where knowledge_items.embedding is not null
    and (
      knowledge_items.project_id = target_project
      or (include_shared and knowledge_items.project_id = 'shared')
    )
    and (
      knowledge_items.project_id = 'shared'
      or brain_private.has_project_role(knowledge_items.project_id, 'viewer')
    )
  order by knowledge_items.embedding <=> query_embedding
  limit greatest(1, least(match_count, 50))
$$;

grant execute on function public.search_project_knowledge(
  text, extensions.vector, integer, boolean
) to authenticated;

alter publication supabase_realtime add table public.tasks;
alter publication supabase_realtime add table public.runs;
alter publication supabase_realtime add table public.turns;
alter publication supabase_realtime add table public.approvals;
alter publication supabase_realtime add table public.deployments;
