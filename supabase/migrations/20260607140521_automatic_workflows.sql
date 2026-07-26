alter table public.tasks
  add column if not exists source_path text,
  add column if not exists source_hash text,
  add column if not exists automation text not null default 'manual';

alter table public.runs
  add column if not exists workflow_id text,
  add column if not exists automatic boolean not null default false,
  add column if not exists executor_identity text;

alter table public.turns
  add column if not exists executor_identity text;

alter table public.knowledge_items
  add column if not exists curated_identity text;

create table public.workflows (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  task_id text references public.tasks(id) on delete set null,
  task_path text not null,
  source_hash text not null,
  idempotency_key text not null unique,
  retry_of text references public.workflows(id) on delete set null,
  title text not null,
  status text not null check (
    status in (
      'ready', 'queued', 'planning', 'executing', 'validating',
      'delivered', 'blocked', 'failed', 'cancelled'
    )
  ),
  pipeline text check (pipeline in ('research', 'organize', 'delivery')),
  depth text not null default 'normal',
  priority text not null default 'normal',
  max_cost_usd numeric(12, 6) not null default 1,
  cost_usd numeric(12, 6) not null default 0,
  automatic boolean not null default true,
  created_by text,
  retried_by text,
  run_id text references public.runs(id) on delete set null,
  branch text,
  pull_request_url text,
  artifact_path text,
  approval_id text references public.approvals(id) on delete set null,
  checks jsonb not null default '[]'::jsonb,
  error text,
  queued_at timestamptz,
  planning_at timestamptz,
  executing_at timestamptz,
  validating_at timestamptz,
  delivered_at timestamptz,
  blocked_at timestamptz,
  failed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.tasks
  add column if not exists workflow_id text
  references public.workflows(id) on delete set null;

alter table public.runs
  add constraint runs_workflow_fk
  foreign key (workflow_id) references public.workflows(id) on delete set null;

create table public.automation_policies (
  id text primary key,
  project_id text not null unique
    references public.projects(id) on delete cascade,
  enabled boolean not null default false,
  allowed_pipelines text[] not null
    default array['research', 'organize', 'delivery']::text[],
  checks jsonb not null default '[]'::jsonb,
  check_timeout_ms integer not null default 900000,
  auto_merge boolean not null default true,
  auto_deploy boolean not null default false,
  rollout text not null default 'disabled',
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.budget_reservations (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  run_id text references public.runs(id) on delete set null,
  workflow_id text references public.workflows(id) on delete set null,
  model text not null,
  day date not null,
  amount_usd numeric(12, 6) not null check (amount_usd > 0),
  actual_cost_usd numeric(12, 6),
  status text not null check (status in ('reserved', 'settled', 'released')),
  release_reason text,
  settled_at timestamptz,
  released_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.usage_events (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  run_id text references public.runs(id) on delete set null,
  workflow_id text references public.workflows(id) on delete set null,
  reservation_id text not null unique
    references public.budget_reservations(id) on delete restrict,
  provider text not null,
  model text not null,
  upstream_model text not null,
  day date not null,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  cost_usd numeric(12, 6) not null check (cost_usd >= 0),
  status text not null default 'settled' check (status = 'settled'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.provider_credentials (
  id text primary key,
  provider text not null unique,
  storage text not null,
  configured boolean not null default false,
  last_four text,
  updated_by text,
  last_tested_at timestamptz,
  last_test_status text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index workflows_project_status_idx
  on public.workflows (project_id, status, updated_at desc);
create index workflows_task_idx on public.workflows (task_id);
create index budget_reservations_project_day_idx
  on public.budget_reservations (project_id, day, status);
create index budget_reservations_workflow_idx
  on public.budget_reservations (workflow_id, status);
create index usage_events_project_day_idx
  on public.usage_events (project_id, day, created_at desc);
create index usage_events_workflow_idx
  on public.usage_events (workflow_id, created_at);

create or replace function brain_private.reject_usage_event_mutation()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog
as $$
begin
  raise exception 'usage_events is an immutable ledger';
end
$$;

create trigger usage_events_immutable
before update or delete on public.usage_events
for each row execute function brain_private.reject_usage_event_mutation();

alter table public.workflows enable row level security;
alter table public.automation_policies enable row level security;
alter table public.budget_reservations enable row level security;
alter table public.usage_events enable row level security;
alter table public.provider_credentials enable row level security;

create policy workflows_member_read on public.workflows
for select to authenticated
using (brain_private.has_project_role(project_id, 'viewer'));

create policy workflows_contributor_write on public.workflows
for insert to authenticated
with check (brain_private.has_project_role(project_id, 'contributor'));

create policy workflows_contributor_update on public.workflows
for update to authenticated
using (brain_private.has_project_role(project_id, 'contributor'))
with check (brain_private.has_project_role(project_id, 'contributor'));

create policy automation_policies_member_read on public.automation_policies
for select to authenticated
using (brain_private.has_project_role(project_id, 'viewer'));

create policy automation_policies_owner_update on public.automation_policies
for update to authenticated
using (brain_private.has_project_role(project_id, 'owner'))
with check (brain_private.has_project_role(project_id, 'owner'));

create policy budget_reservations_member_read on public.budget_reservations
for select to authenticated
using (brain_private.has_project_role(project_id, 'viewer'));

create policy usage_events_member_read on public.usage_events
for select to authenticated
using (brain_private.has_project_role(project_id, 'viewer'));

create policy provider_credentials_owner_read on public.provider_credentials
for select to authenticated
using (
  exists (
    select 1
    from public.project_memberships
    where user_id = (select auth.uid())
      and role = 'owner'
  )
);

grant select on public.workflows, public.automation_policies,
  public.budget_reservations, public.usage_events,
  public.provider_credentials to authenticated;
grant insert, update on public.workflows to authenticated;
grant update on public.automation_policies to authenticated;

create or replace function brain_private.reserve_budget(
  p_project_id text,
  p_run_id text,
  p_workflow_id text,
  p_model text,
  p_amount_usd numeric,
  p_max_run_usd numeric,
  p_global_day_limit_usd numeric
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, brain_private
as $$
declare
  project_row public.projects;
  current_day date := current_date;
  per_run_limit numeric;
  project_spent numeric;
  project_reserved numeric;
  global_spent numeric;
  global_reserved numeric;
  workflow_spent numeric;
  workflow_reserved numeric;
  reservation public.budget_reservations;
begin
  if p_amount_usd is null or p_amount_usd <= 0 then
    raise exception 'a positive measurable reservation is required';
  end if;

  perform pg_advisory_xact_lock(
    hashtext('sharedbrain:global-budget:' || current_day::text)
  );

  select * into project_row
  from public.projects
  where id = p_project_id
  for update;
  if not found then raise exception 'project not found'; end if;

  per_run_limit := least(
    coalesce(p_max_run_usd, project_row.budget_per_run_usd),
    project_row.budget_per_run_usd
  );

  select coalesce(sum(cost_usd), 0) into project_spent
  from public.usage_events
  where project_id = p_project_id and day = current_day;

  select coalesce(sum(amount_usd), 0) into project_reserved
  from public.budget_reservations
  where project_id = p_project_id
    and day = current_day and status = 'reserved';

  select coalesce(sum(cost_usd), 0) into global_spent
  from public.usage_events where day = current_day;

  select coalesce(sum(amount_usd), 0) into global_reserved
  from public.budget_reservations
  where day = current_day and status = 'reserved';

  select coalesce(sum(cost_usd), 0) into workflow_spent
  from public.usage_events where workflow_id = p_workflow_id;

  select coalesce(sum(amount_usd), 0) into workflow_reserved
  from public.budget_reservations
  where workflow_id = p_workflow_id and status = 'reserved';

  if workflow_spent + workflow_reserved + p_amount_usd > per_run_limit then
    raise exception 'run reservation exceeds budget';
  end if;
  if project_spent + project_reserved + p_amount_usd >
    project_row.budget_per_day_usd then
    raise exception 'project daily budget exceeded';
  end if;
  if global_spent + global_reserved + p_amount_usd >
    p_global_day_limit_usd then
    raise exception 'global daily budget exceeded';
  end if;

  insert into public.budget_reservations (
    id, project_id, run_id, workflow_id, model, day, amount_usd, status
  ) values (
    'res_' || replace(gen_random_uuid()::text, '-', ''),
    p_project_id, p_run_id, p_workflow_id, p_model,
    current_day, p_amount_usd, 'reserved'
  ) returning * into reservation;

  return jsonb_build_object(
    'reservation', to_jsonb(reservation),
    'project_ratio',
      (project_spent + project_reserved + p_amount_usd) /
      nullif(project_row.budget_per_day_usd, 0),
    'global_ratio',
      (global_spent + global_reserved + p_amount_usd) /
      nullif(p_global_day_limit_usd, 0)
  );
end
$$;

create or replace function brain_private.settle_budget(
  p_reservation_id text,
  p_usage jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, brain_private
as $$
declare
  reservation public.budget_reservations;
  event_row public.usage_events;
  actual_cost numeric := (p_usage->>'cost_usd')::numeric;
begin
  select * into reservation
  from public.budget_reservations
  where id = p_reservation_id and status = 'reserved'
  for update;
  if not found then raise exception 'budget reservation is not active'; end if;
  if actual_cost is null then raise exception 'measured cost is required'; end if;
  if actual_cost > reservation.amount_usd then
    raise exception 'measured cost exceeds the reserved amount';
  end if;

  insert into public.usage_events (
    id, project_id, run_id, workflow_id, reservation_id,
    provider, model, upstream_model, day, input_tokens,
    output_tokens, cost_usd
  ) values (
    'use_' || replace(gen_random_uuid()::text, '-', ''),
    reservation.project_id, reservation.run_id, reservation.workflow_id,
    reservation.id, p_usage->>'provider', p_usage->>'model',
    coalesce(p_usage->>'upstream_model', p_usage->>'model'),
    reservation.day, coalesce((p_usage->>'input_tokens')::bigint, 0),
    coalesce((p_usage->>'output_tokens')::bigint, 0), actual_cost
  ) returning * into event_row;

  update public.budget_reservations
  set status = 'settled', actual_cost_usd = actual_cost,
      settled_at = now(), updated_at = now()
  where id = reservation.id;

  return to_jsonb(event_row);
end
$$;

create or replace function brain_private.release_job(
  p_job_id text,
  p_worker_id text,
  p_delay_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, brain_private, pgmq
as $$
declare
  released brain_private.job_state;
  new_msg_id bigint;
begin
  select * into released
  from brain_private.job_state
  where job_id = p_job_id
    and lease_owner = p_worker_id
    and status = 'leased'
  for update;
  if not found then raise exception 'invalid job lease'; end if;

  perform pgmq.archive('sharedbrain_jobs', released.msg_id);
  select pgmq.send(
    'sharedbrain_jobs',
    jsonb_build_object('job_id', released.job_id),
    greatest(1, p_delay_seconds)
  ) into new_msg_id;

  update brain_private.job_state
  set msg_id = new_msg_id, status = 'queued', lease_owner = null,
      heartbeat_at = null, updated_at = now()
  where job_id = released.job_id
  returning * into released;

  return to_jsonb(released) || jsonb_build_object('id', released.job_id);
end
$$;

create or replace function public.brain_reserve_budget(
  p_project_id text,
  p_run_id text,
  p_workflow_id text,
  p_model text,
  p_amount_usd numeric,
  p_max_run_usd numeric,
  p_global_day_limit_usd numeric
)
returns jsonb language sql security invoker
set search_path = pg_catalog, brain_private
as $$
  select brain_private.reserve_budget(
    p_project_id, p_run_id, p_workflow_id, p_model,
    p_amount_usd, p_max_run_usd, p_global_day_limit_usd
  )
$$;

create or replace function public.brain_settle_budget(
  p_reservation_id text,
  p_usage jsonb
)
returns jsonb language sql security invoker
set search_path = pg_catalog, brain_private
as $$ select brain_private.settle_budget(p_reservation_id, p_usage) $$;

create or replace function public.brain_release_job(
  job_id text,
  worker_id text,
  delay_seconds integer
)
returns jsonb language sql security invoker
set search_path = pg_catalog, brain_private
as $$ select brain_private.release_job(job_id, worker_id, delay_seconds) $$;

revoke all on function public.brain_reserve_budget(
  text, text, text, text, numeric, numeric, numeric
) from public, anon, authenticated;
revoke all on function public.brain_settle_budget(text, jsonb)
  from public, anon, authenticated;
revoke all on function public.brain_release_job(text, text, integer)
  from public, anon, authenticated;
grant execute on function public.brain_reserve_budget(
  text, text, text, text, numeric, numeric, numeric
) to service_role;
grant execute on function public.brain_settle_budget(text, jsonb)
  to service_role;
grant execute on function public.brain_release_job(text, text, integer)
  to service_role;

update public.projects
set budget_per_run_usd = 1,
    budget_per_day_usd = 5,
    allowed_providers = array['deepseek', 'litellm', 'codex']::text[],
    allowed_models = array['brain-fast', 'brain-deep', 'brain-code']::text[],
    updated_at = now()
where id in ('sharedbrain', 'voicetree');

insert into public.automation_policies (
  id, project_id, enabled, checks, auto_merge, auto_deploy, rollout
)
select
  'aut_' || replace(gen_random_uuid()::text, '-', ''),
  id,
  true,
  case
    when id = 'sharedbrain'
      then '["node --test", "node --check apps/gateway/server.mjs"]'::jsonb
    else '["pnpm run test:t0:local"]'::jsonb
  end,
  true,
  false,
  'pilot'
from public.projects
where id in ('sharedbrain', 'voicetree')
on conflict (project_id) do update
set enabled = excluded.enabled,
    checks = excluded.checks,
    auto_merge = excluded.auto_merge,
    auto_deploy = excluded.auto_deploy,
    rollout = excluded.rollout,
    updated_at = now();

alter publication supabase_realtime add table public.workflows;
alter publication supabase_realtime add table public.usage_events;
