-- SharedBrain live evolution.
-- This migration is intentionally additive: it preserves synthetic sandbox rows,
-- enables live rows, and keeps all financial transfer functionality blocked.

alter table public.runs
  add column if not exists local_author_id text;
alter table public.turns
  add column if not exists local_author_id text;

alter table public.data_sources
  drop constraint if exists data_sources_synthetic_check;
alter table public.data_sources
  alter column synthetic set default false,
  add column if not exists root text,
  add column if not exists local_only boolean not null default true;

alter table public.data_objects
  drop constraint if exists data_objects_synthetic_check;
alter table public.data_objects
  alter column synthetic set default false,
  add column if not exists local_only boolean not null default true,
  add column if not exists provenance jsonb not null default '{}'::jsonb;

alter table public.memory_units
  drop constraint if exists memory_units_synthetic_check;
alter table public.memory_units
  alter column synthetic set default false,
  add column if not exists data_source_id text references public.data_sources(id) on delete set null,
  add column if not exists snapshot_id text,
  add column if not exists status text not null default 'active',
  add column if not exists pinned boolean not null default false,
  add column if not exists source_count integer not null default 1,
  add column if not exists last_confirmed_at timestamptz,
  add column if not exists forgotten_at timestamptz,
  add column if not exists policy_event_id text,
  add column if not exists embedding extensions.vector(1536);

alter table public.context_packs
  drop constraint if exists context_packs_synthetic_check;
alter table public.context_packs
  alter column synthetic set default false,
  add column if not exists layers jsonb not null default '["device"]'::jsonb,
  add column if not exists snapshot_id text;

alter table public.improvement_campaigns
  drop constraint if exists improvement_campaigns_synthetic_check;
alter table public.improvement_campaigns
  alter column synthetic set default false,
  add column if not exists specialists jsonb not null default '[]'::jsonb,
  add column if not exists max_iterations integer not null default 3,
  add column if not exists iteration integer not null default 0,
  add column if not exists deadline_at timestamptz,
  add column if not exists execution_scope text,
  add column if not exists production_write_allowed boolean not null default false,
  add column if not exists candidate_version_id text,
  add column if not exists reward_block_id text;

alter table public.satisfaction_decisions
  drop constraint if exists satisfaction_decisions_synthetic_check;
alter table public.satisfaction_decisions
  alter column synthetic set default false;

alter table public.compute_nodes
  drop constraint if exists compute_nodes_synthetic_check;
alter table public.compute_nodes
  alter column synthetic set default false,
  add column if not exists kind text not null default 'worker',
  add column if not exists cpu_model text,
  add column if not exists platform text,
  add column if not exists release text,
  add column if not exists architecture text,
  add column if not exists token_hash text,
  add column if not exists fault_mode text,
  add column if not exists resource_mode text not null default 'balanced',
  add column if not exists processing_enabled boolean not null default true,
  add column if not exists private_work_allowed boolean not null default false,
  add column if not exists foreground_service boolean not null default false,
  add column if not exists notification_visible boolean not null default false,
  add column if not exists app_open boolean not null default false,
  add column if not exists background_window_active boolean not null default false,
  add column if not exists on_battery boolean not null default false,
  add column if not exists battery_percent numeric(6, 2) not null default 100,
  add column if not exists temperature_c numeric(6, 2) not null default 40,
  add column if not exists maximum_temperature_c numeric(6, 2) not null default 85,
  add column if not exists minimum_battery_percent numeric(6, 2) not null default 20,
  add column if not exists latency_ms numeric(12, 3) not null default 0,
  add column if not exists cost_per_hour numeric(12, 6) not null default 0,
  add column if not exists load numeric(6, 4) not null default 0,
  add column if not exists rejected_results integer not null default 0,
  add column if not exists last_seen_at timestamptz;

alter table public.compute_jobs
  drop constraint if exists compute_jobs_synthetic_check;
alter table public.compute_jobs
  alter column synthetic set default false,
  alter column campaign_id drop not null,
  alter column workflow_id drop not null,
  alter column graph_node_id drop not null,
  alter column context_pack_id drop not null,
  alter column payload_hash drop not null,
  add column if not exists specialty text,
  add column if not exists job_class text not null default 'cpu',
  add column if not exists useful_work boolean not null default true,
  add column if not exists sensitivity text not null default 'private',
  add column if not exists execution_scope text,
  add column if not exists executor text,
  add column if not exists work_receipt_id text,
  add column if not exists payload jsonb not null default '{}'::jsonb,
  add column if not exists assigned_at timestamptz;

create table if not exists public.job_checkpoints (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  campaign_id text references public.improvement_campaigns(id) on delete set null,
  context_pack_id text references public.context_packs(id) on delete set null,
  job_id text not null references public.compute_jobs(id) on delete cascade,
  node_id text not null,
  seq integer not null default 0,
  stage text not null default 'checkpoint',
  status text not null default 'running',
  progress numeric(6, 5) not null default 0 check (progress >= 0 and progress <= 1),
  message text not null default '',
  artifact_hash text not null,
  content_redacted boolean not null default true check (content_redacted = true),
  immutable boolean not null default true check (immutable = true),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (job_id, seq, artifact_hash)
);

alter table public.job_results
  drop constraint if exists job_results_synthetic_check;
alter table public.job_results
  alter column synthetic set default false,
  alter column campaign_id drop not null,
  alter column claimed_output_hash drop not null,
  add column if not exists work_receipt_id text;

alter table public.verifications
  drop constraint if exists verifications_synthetic_check;
alter table public.verifications
  drop constraint if exists verifications_verifier_node_id_fkey;
alter table public.verifications
  alter column synthetic set default false,
  alter column campaign_id drop not null,
  alter column claim_matches drop not null,
  alter column expected_hash drop not null,
  add column if not exists verifier_node_ids jsonb not null default '[]'::jsonb,
  add column if not exists quorum_size integer not null default 1,
  add column if not exists quorum_passed integer not null default 0;

alter table public.contributions
  drop constraint if exists contributions_synthetic_check;
alter table public.contributions
  alter column synthetic set default false;

alter table public.reward_accounts
  drop constraint if exists reward_accounts_synthetic_check,
  drop constraint if exists reward_accounts_transferable_check,
  drop constraint if exists reward_accounts_monetary_value_check,
  drop constraint if exists reward_accounts_node_id_fkey;
alter table public.reward_accounts
  alter column synthetic set default false,
  alter column asset set default 'SBR',
  alter column node_id drop not null,
  alter column balance type numeric(24, 8) using balance::numeric,
  add column if not exists owner_type text,
  add column if not exists owner_id text,
  add column if not exists production_ledger_locked boolean not null default true,
  add column if not exists simulation boolean not null default false;
alter table public.reward_accounts
  add constraint reward_accounts_non_transferable_check
  check (transferable = false and monetary_value = 0);

alter table public.reward_events
  drop constraint if exists reward_events_synthetic_check,
  drop constraint if exists reward_events_contribution_id_key,
  drop constraint if exists reward_events_contribution_id_fkey,
  drop constraint if exists reward_events_node_id_fkey,
  drop constraint if exists reward_events_amount_check;
alter table public.reward_events
  alter column synthetic set default false,
  alter column asset set default 'SBR',
  alter column contribution_id drop not null,
  alter column node_id drop not null,
  alter column amount type numeric(24, 8) using amount::numeric,
  add column if not exists allocation_id text,
  add column if not exists transferable boolean not null default false,
  add column if not exists production_ledger_locked boolean not null default true,
  add column if not exists simulation boolean not null default false;
alter table public.reward_events
  add constraint reward_events_positive_amount_check check (amount > 0),
  add constraint reward_events_non_transferable_check check (transferable = false);

create table if not exists public.live_profiles (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  active boolean not null default false,
  mode text not null default 'local-live',
  workspace_root text,
  network_enabled boolean not null default false,
  consent_id text,
  consent_version text,
  activated_at timestamptz,
  deactivated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.device_consents (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  version text not null,
  accepted boolean not null,
  workspace_root text not null,
  scopes jsonb not null default '{}'::jsonb,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.live_profiles
  drop constraint if exists live_profiles_consent_id_fkey;
alter table public.live_profiles
  add constraint live_profiles_consent_id_fkey
  foreign key (consent_id) references public.device_consents(id) on delete set null;

create table if not exists public.pairing_sessions (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  node_id text references public.compute_nodes(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_snapshots (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  workspace_root text not null,
  file_count integer not null default 0,
  indexed_bytes bigint not null default 0,
  text_bytes bigint not null default 0,
  languages jsonb not null default '[]'::jsonb,
  files jsonb not null default '[]'::jsonb,
  signal_count integer not null default 0,
  truncated boolean not null default false,
  content_hash text not null,
  duration_ms bigint not null default 0,
  last_confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.node_heartbeats (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  node_id text not null references public.compute_nodes(id) on delete cascade,
  status text not null,
  load numeric(6, 4) not null default 0,
  last_seen_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (node_id)
);

create table if not exists public.operational_profiles (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  scope text not null check (scope in ('user', 'tenant', 'project')),
  scope_id text not null,
  name text not null,
  status text not null default 'active',
  preferences jsonb not null default '{}'::jsonb,
  policies jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, scope, scope_id)
);

create table if not exists public.context_deliveries (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  context_pack_id text not null references public.context_packs(id) on delete cascade,
  application text not null,
  external_session_id text,
  authorized boolean not null check (authorized = true),
  status text not null,
  token_budget integer not null default 0,
  local_only boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.memory_policy_events (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  memory_unit_id text not null references public.memory_units(id) on delete cascade,
  action text not null check (action in ('forget', 'pin', 'unpin', 'supersede')),
  reason text,
  approved_by text not null,
  immutable boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.campaign_agents (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  campaign_id text not null references public.improvement_campaigns(id) on delete cascade,
  graph_node_id text references public.graph_nodes(id) on delete set null,
  specialty text not null,
  role text not null,
  status text not null,
  model text not null,
  execution_scope text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.campaign_versions (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  campaign_id text not null references public.improvement_campaigns(id) on delete cascade,
  iteration integer not null,
  baseline_context_pack_id text not null references public.context_packs(id) on delete restrict,
  receipt_ids jsonb not null default '[]'::jsonb,
  quality numeric(8, 6) not null default 0,
  status text not null,
  immutable boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.resource_policies (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  node_id text not null references public.compute_nodes(id) on delete cascade,
  mode text not null check (mode in ('silent', 'balanced', 'maximum')),
  processing_enabled boolean not null default true,
  max_cpu_cores integer not null default 1,
  max_gpu_units integer not null default 0,
  max_ram_gb integer not null default 1,
  maximum_temperature_c numeric(6, 2) not null default 85,
  minimum_battery_percent numeric(6, 2) not null default 20,
  visible_processing_required boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (node_id)
);
alter table public.resource_policies
  add column if not exists max_cpu_cores integer not null default 1,
  add column if not exists max_gpu_units integer not null default 0,
  add column if not exists max_ram_gb integer not null default 1;

create table if not exists public.work_receipts (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  campaign_id text not null references public.improvement_campaigns(id) on delete cascade,
  job_id text not null references public.compute_jobs(id) on delete cascade,
  result_id text not null references public.job_results(id) on delete cascade,
  verification_id text not null references public.verifications(id) on delete cascade,
  node_id text not null references public.compute_nodes(id) on delete restrict,
  verifier_node_ids jsonb not null default '[]'::jsonb,
  input_hash text not null,
  output_hash text not null,
  reproducible boolean not null,
  quality numeric(8, 6) not null,
  novelty numeric(8, 6) not null,
  useful_score numeric(10, 8) not null,
  status text not null check (status in ('accepted', 'rejected')),
  executor text not null,
  immutable boolean not null default true,
  synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (result_id)
);

create table if not exists public.verifier_assignments (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  campaign_id text not null references public.improvement_campaigns(id) on delete cascade,
  result_id text not null references public.job_results(id) on delete cascade,
  verification_id text not null references public.verifications(id) on delete cascade,
  verifier_node_id text not null,
  selected_randomly boolean not null default true,
  passed boolean not null,
  reproducible boolean not null,
  immutable boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (verification_id, verifier_node_id)
);

create table if not exists public.reward_blocks (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  campaign_id text not null references public.improvement_campaigns(id) on delete cascade,
  height bigint not null unique,
  previous_hash text not null,
  block_hash text not null unique,
  receipt_ids jsonb not null default '[]'::jsonb,
  useful_work_count integer not null check (useful_work_count > 0),
  subsidy numeric(24, 8) not null check (subsidy >= 0),
  asset text not null default 'SBR',
  target_seconds integer not null default 600,
  ordering_pow text not null,
  transferable boolean not null default false check (transferable = false),
  production_ledger_locked boolean not null default true check (production_ledger_locked = true),
  simulation boolean not null default false check (simulation = false),
  immutable boolean not null default true,
  sealed_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.reward_allocations (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  campaign_id text not null references public.improvement_campaigns(id) on delete cascade,
  block_id text not null references public.reward_blocks(id) on delete cascade,
  account_id text not null references public.reward_accounts(id) on delete restrict,
  owner_type text not null,
  owner_id text not null,
  amount numeric(24, 8) not null check (amount > 0),
  asset text not null default 'SBR',
  role text not null,
  transferable boolean not null default false check (transferable = false),
  production_ledger_locked boolean not null default true check (production_ledger_locked = true),
  simulation boolean not null default false check (simulation = false),
  immutable boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.telemetry_events (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  kind text not null check (kind in ('version', 'crash', 'performance', 'health')),
  payload jsonb not null default '{}'::jsonb,
  contains_content boolean not null default false check (contains_content = false),
  contains_file_names boolean not null default false check (contains_file_names = false),
  contains_memory boolean not null default false check (contains_memory = false),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.release_channels (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  name text not null,
  status text not null,
  signed_updates_required boolean not null default true,
  current_version text not null,
  artifact_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, name)
);

alter table public.improvement_campaigns
  drop constraint if exists improvement_campaign_candidate_version_fk;
alter table public.improvement_campaigns
  add constraint improvement_campaign_candidate_version_fk
  foreign key (candidate_version_id) references public.campaign_versions(id) on delete set null;
alter table public.improvement_campaigns
  drop constraint if exists improvement_campaign_reward_block_fk;
alter table public.improvement_campaigns
  add constraint improvement_campaign_reward_block_fk
  foreign key (reward_block_id) references public.reward_blocks(id) on delete set null;

alter table public.memory_units
  drop constraint if exists memory_units_policy_event_fk;
alter table public.memory_units
  add constraint memory_units_policy_event_fk
  foreign key (policy_event_id) references public.memory_policy_events(id) on delete set null;

create index if not exists memory_units_embedding_hnsw_idx
  on public.memory_units using hnsw (embedding vector_cosine_ops)
  where embedding is not null and status = 'active';
create index if not exists context_deliveries_project_created_idx
  on public.context_deliveries (project_id, created_at desc);
create index if not exists job_checkpoints_job_seq_idx
  on public.job_checkpoints (job_id, seq);
create index if not exists job_checkpoints_project_created_idx
  on public.job_checkpoints (project_id, created_at desc);
create index if not exists work_receipts_campaign_status_idx
  on public.work_receipts (campaign_id, status, created_at);
create index if not exists reward_blocks_project_height_idx
  on public.reward_blocks (project_id, height desc);
create index if not exists telemetry_events_project_kind_idx
  on public.telemetry_events (project_id, kind, created_at desc);

alter table public.live_profiles enable row level security;
alter table public.device_consents enable row level security;
alter table public.pairing_sessions enable row level security;
alter table public.workspace_snapshots enable row level security;
alter table public.node_heartbeats enable row level security;
alter table public.operational_profiles enable row level security;
alter table public.context_deliveries enable row level security;
alter table public.memory_policy_events enable row level security;
alter table public.campaign_agents enable row level security;
alter table public.campaign_versions enable row level security;
alter table public.resource_policies enable row level security;
alter table public.job_checkpoints enable row level security;
alter table public.work_receipts enable row level security;
alter table public.verifier_assignments enable row level security;
alter table public.reward_blocks enable row level security;
alter table public.reward_allocations enable row level security;
alter table public.telemetry_events enable row level security;
alter table public.release_channels enable row level security;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'live_profiles', 'device_consents', 'pairing_sessions',
    'workspace_snapshots', 'node_heartbeats', 'operational_profiles',
    'context_deliveries', 'memory_policy_events', 'campaign_agents',
    'campaign_versions', 'resource_policies', 'job_checkpoints', 'work_receipts',
    'verifier_assignments', 'reward_blocks', 'reward_allocations',
    'telemetry_events', 'release_channels'
  ]
  loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (brain_private.has_project_role(project_id, ''viewer''))',
      table_name || '_member_read',
      table_name
    );
  end loop;
exception
  when duplicate_object then null;
end;
$$;

create policy satisfaction_member_insert
on public.satisfaction_decisions
for insert to authenticated
with check (brain_private.has_project_role(project_id, 'contributor'));

create policy resource_policies_owner_update
on public.resource_policies
for update to authenticated
using (brain_private.has_project_role(project_id, 'owner'))
with check (brain_private.has_project_role(project_id, 'owner'));

create policy job_checkpoints_member_insert
on public.job_checkpoints
for insert to authenticated
with check (
  brain_private.has_project_role(project_id, 'contributor')
  and content_redacted = true
  and immutable = true
);

create policy job_checkpoints_member_update
on public.job_checkpoints
for update to authenticated
using (brain_private.has_project_role(project_id, 'contributor'))
with check (
  brain_private.has_project_role(project_id, 'contributor')
  and content_redacted = true
  and immutable = true
);

create policy telemetry_member_insert
on public.telemetry_events
for insert to authenticated
with check (
  brain_private.has_project_role(project_id, 'contributor')
  and contains_content = false
  and contains_file_names = false
  and contains_memory = false
);

grant select on public.live_profiles, public.device_consents,
  public.pairing_sessions, public.workspace_snapshots, public.node_heartbeats,
  public.operational_profiles, public.context_deliveries,
  public.memory_policy_events, public.campaign_agents,
  public.campaign_versions, public.resource_policies, public.job_checkpoints,
  public.work_receipts,
  public.verifier_assignments, public.reward_blocks,
  public.reward_allocations, public.telemetry_events,
  public.release_channels to authenticated;
grant insert on public.satisfaction_decisions, public.telemetry_events,
  public.job_checkpoints
  to authenticated;
grant update on public.resource_policies, public.job_checkpoints to authenticated;
grant all on public.live_profiles, public.device_consents,
  public.pairing_sessions, public.workspace_snapshots, public.node_heartbeats,
  public.operational_profiles, public.context_deliveries,
  public.memory_policy_events, public.campaign_agents,
  public.campaign_versions, public.resource_policies, public.job_checkpoints,
  public.work_receipts,
  public.verifier_assignments, public.reward_blocks,
  public.reward_allocations, public.telemetry_events,
  public.release_channels to service_role;

insert into storage.buckets (id, name, public)
values ('sharedbrain-artifacts', 'sharedbrain-artifacts', false)
on conflict (id) do update set public = false;

create policy sharedbrain_artifacts_member_read
on storage.objects
for select to authenticated
using (
  bucket_id = 'sharedbrain-artifacts'
  and brain_private.has_project_role((storage.foldername(name))[1], 'viewer')
  and (storage.foldername(name))[2] = (select auth.uid())::text
);

create policy sharedbrain_artifacts_member_insert
on storage.objects
for insert to authenticated
with check (
  bucket_id = 'sharedbrain-artifacts'
  and brain_private.has_project_role((storage.foldername(name))[1], 'contributor')
  and (storage.foldername(name))[2] = (select auth.uid())::text
);

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'improvement_campaigns', 'compute_nodes', 'compute_jobs',
    'job_checkpoints', 'work_receipts', 'reward_blocks'
  ]
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_name
    ) then
      execute format(
        'alter publication supabase_realtime add table public.%I',
        table_name
      );
    end if;
  end loop;
end;
$$;
