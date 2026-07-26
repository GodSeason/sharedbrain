create table public.data_sources (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  scenario_id text,
  kind text not null,
  name text not null,
  layer text not null check (layer in ('device', 'tenant', 'global')),
  synthetic boolean not null default true check (synthetic = true),
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.data_objects (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  source_id text not null references public.data_sources(id) on delete cascade,
  scenario_id text,
  layer text not null check (layer in ('device', 'tenant', 'global')),
  media_type text not null,
  content text not null,
  content_hash text not null,
  promoted_from_id text references public.data_objects(id) on delete set null,
  synthetic boolean not null default true check (synthetic = true),
  immutable boolean not null default true,
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_id, content_hash, layer)
);

create table public.memory_units (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  data_object_id text not null references public.data_objects(id) on delete cascade,
  source_id text not null references public.data_sources(id) on delete cascade,
  layer text not null check (layer in ('device', 'tenant', 'global')),
  kind text not null check (
    kind in ('fact', 'preference', 'decision', 'evidence', 'summary')
  ),
  content text not null,
  content_hash text not null,
  version integer not null default 1,
  confidence numeric(5, 4) not null default 1,
  sources jsonb not null default '[]'::jsonb,
  synthetic boolean not null default true check (synthetic = true),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.context_packs (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  query text not null,
  acceptance_criteria jsonb not null default '[]'::jsonb,
  memory_unit_ids jsonb not null default '[]'::jsonb,
  content text not null,
  baseline_tokens integer not null,
  compiled_tokens integer not null,
  token_savings integer not null,
  savings_ratio numeric(8, 6) not null,
  baseline_quality numeric(6, 4) not null,
  compiled_quality numeric(6, 4) not null,
  expansion_rounds integer not null default 0,
  sources jsonb not null default '[]'::jsonb,
  archive_path text,
  status text not null default 'ready',
  synthetic boolean not null default true check (synthetic = true),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.improvement_campaigns (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  context_pack_id text not null references public.context_packs(id) on delete restrict,
  workflow_id text not null references public.workflows(id) on delete cascade,
  objective text not null,
  acceptance_criteria jsonb not null default '[]'::jsonb,
  budget_points integer not null check (budget_points >= 0),
  spent_points integer not null default 0,
  status text not null check (
    status in ('ready', 'running', 'awaiting_satisfaction', 'delivered', 'cancelled')
  ),
  checkpoint text not null,
  convergence_score numeric(6, 4) not null default 0,
  rejected_results jsonb not null default '[]'::jsonb,
  last_satisfaction_decision_id text,
  synthetic boolean not null default true check (synthetic = true),
  started_at timestamptz,
  awaiting_satisfaction_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.satisfaction_decisions (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  campaign_id text not null references public.improvement_campaigns(id) on delete cascade,
  decision text not null check (decision in ('accept', 'reopen', 'elevate')),
  reason text,
  criteria jsonb not null default '[]'::jsonb,
  decided_by text not null,
  synthetic boolean not null default true check (synthetic = true),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.improvement_campaigns
  add constraint improvement_campaign_last_satisfaction_fk
  foreign key (last_satisfaction_decision_id)
  references public.satisfaction_decisions(id) on delete set null;

create table public.compute_nodes (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  owner text not null,
  name text not null,
  class text not null check (class in ('local', 'tenant', 'public')),
  cpu_cores integer not null check (cpu_cores > 0),
  gpu_units integer not null default 0 check (gpu_units >= 0),
  ram_gb integer not null check (ram_gb > 0),
  capabilities jsonb not null default '[]'::jsonb,
  trust_score numeric(5, 4) not null default 1,
  status text not null default 'online',
  behavior text not null default 'honest',
  executor text not null,
  network_enabled boolean not null default false,
  host_access boolean not null default false,
  synthetic boolean not null default true check (synthetic = true),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.compute_jobs (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  campaign_id text not null references public.improvement_campaigns(id) on delete cascade,
  workflow_id text not null references public.workflows(id) on delete cascade,
  graph_node_id text not null references public.graph_nodes(id) on delete cascade,
  context_pack_id text not null references public.context_packs(id) on delete restrict,
  assigned_node_id text not null references public.compute_nodes(id) on delete restrict,
  stage text not null,
  attempt integer not null default 1,
  retry_of text references public.compute_jobs(id) on delete set null,
  payload_hash text not null,
  status text not null check (
    status in ('queued', 'running', 'submitted', 'verified', 'rejected', 'cancelled')
  ),
  result_id text,
  verification_id text,
  network_enabled boolean not null default false,
  host_access boolean not null default false,
  synthetic boolean not null default true check (synthetic = true),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, graph_node_id, assigned_node_id, attempt)
);

create table public.job_results (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  campaign_id text not null references public.improvement_campaigns(id) on delete cascade,
  job_id text not null unique references public.compute_jobs(id) on delete cascade,
  node_id text not null references public.compute_nodes(id) on delete restrict,
  output jsonb not null,
  output_hash text not null,
  claimed_output_hash text not null,
  cpu_seconds numeric(12, 4) not null default 0,
  gpu_seconds numeric(12, 4) not null default 0,
  status text not null check (status in ('submitted', 'accepted', 'rejected')),
  verification_id text,
  executor text not null,
  synthetic boolean not null default true check (synthetic = true),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.verifications (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  campaign_id text not null references public.improvement_campaigns(id) on delete cascade,
  result_id text not null unique references public.job_results(id) on delete cascade,
  verifier_node_id text not null references public.compute_nodes(id) on delete restrict,
  passed boolean not null,
  reproducible boolean not null,
  claim_matches boolean not null,
  expected_hash text not null,
  quality numeric(6, 4) not null,
  novelty numeric(6, 4) not null,
  reasons jsonb not null default '[]'::jsonb,
  synthetic boolean not null default true check (synthetic = true),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.compute_jobs
  add constraint compute_jobs_result_fk
  foreign key (result_id) references public.job_results(id) on delete set null,
  add constraint compute_jobs_verification_fk
  foreign key (verification_id) references public.verifications(id) on delete set null;

alter table public.job_results
  add constraint job_results_verification_fk
  foreign key (verification_id) references public.verifications(id) on delete set null;

create table public.contributions (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  campaign_id text not null references public.improvement_campaigns(id) on delete cascade,
  job_id text not null references public.compute_jobs(id) on delete cascade,
  result_id text not null unique references public.job_results(id) on delete cascade,
  node_id text not null references public.compute_nodes(id) on delete restrict,
  quality numeric(6, 4) not null,
  novelty numeric(6, 4) not null,
  cpu_seconds numeric(12, 4) not null default 0,
  gpu_seconds numeric(12, 4) not null default 0,
  accepted boolean not null,
  points integer not null default 0,
  reward_event_id text,
  reward_status text,
  synthetic boolean not null default true check (synthetic = true),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.reward_accounts (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  node_id text not null references public.compute_nodes(id) on delete cascade,
  asset text not null default 'sandbox-points',
  balance integer not null default 0,
  transferable boolean not null default false check (transferable = false),
  monetary_value numeric(12, 6) not null default 0 check (monetary_value = 0),
  synthetic boolean not null default true check (synthetic = true),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, node_id, asset)
);

create table public.reward_events (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  campaign_id text not null references public.improvement_campaigns(id) on delete cascade,
  contribution_id text not null unique references public.contributions(id) on delete cascade,
  account_id text not null references public.reward_accounts(id) on delete restrict,
  node_id text not null references public.compute_nodes(id) on delete restrict,
  asset text not null default 'sandbox-points',
  amount integer not null check (amount > 0),
  status text not null default 'settled',
  immutable boolean not null default true,
  synthetic boolean not null default true check (synthetic = true),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.contributions
  add constraint contributions_reward_event_fk
  foreign key (reward_event_id) references public.reward_events(id) on delete set null;

create or replace function brain_private.reject_sandbox_immutable_mutation()
returns trigger
language plpgsql
security definer
set search_path = public, brain_private
as $$
begin
  raise exception 'synthetic sandbox immutable record cannot be changed';
end;
$$;

create trigger data_objects_immutable
before update or delete on public.data_objects
for each row execute function brain_private.reject_sandbox_immutable_mutation();

create trigger reward_events_immutable
before update or delete on public.reward_events
for each row execute function brain_private.reject_sandbox_immutable_mutation();

create index data_objects_project_layer_idx
  on public.data_objects (project_id, layer, created_at desc);
create index memory_units_project_kind_idx
  on public.memory_units (project_id, kind, created_at desc);
create index campaigns_project_status_idx
  on public.improvement_campaigns (project_id, status, updated_at desc);
create index compute_jobs_campaign_status_idx
  on public.compute_jobs (campaign_id, status, created_at);
create index reward_events_campaign_idx
  on public.reward_events (campaign_id, created_at);

alter table public.data_sources enable row level security;
alter table public.data_objects enable row level security;
alter table public.memory_units enable row level security;
alter table public.context_packs enable row level security;
alter table public.improvement_campaigns enable row level security;
alter table public.satisfaction_decisions enable row level security;
alter table public.compute_nodes enable row level security;
alter table public.compute_jobs enable row level security;
alter table public.job_results enable row level security;
alter table public.verifications enable row level security;
alter table public.contributions enable row level security;
alter table public.reward_events enable row level security;
alter table public.reward_accounts enable row level security;

create policy data_sources_member_read on public.data_sources
for select to authenticated using (brain_private.has_project_role(project_id, 'viewer'));
create policy data_objects_member_read on public.data_objects
for select to authenticated using (brain_private.has_project_role(project_id, 'viewer'));
create policy memory_units_member_read on public.memory_units
for select to authenticated using (brain_private.has_project_role(project_id, 'viewer'));
create policy context_packs_member_read on public.context_packs
for select to authenticated using (brain_private.has_project_role(project_id, 'viewer'));
create policy campaigns_member_read on public.improvement_campaigns
for select to authenticated using (brain_private.has_project_role(project_id, 'viewer'));
create policy satisfaction_member_read on public.satisfaction_decisions
for select to authenticated using (brain_private.has_project_role(project_id, 'viewer'));
create policy compute_nodes_member_read on public.compute_nodes
for select to authenticated using (brain_private.has_project_role(project_id, 'viewer'));
create policy compute_jobs_member_read on public.compute_jobs
for select to authenticated using (brain_private.has_project_role(project_id, 'viewer'));
create policy job_results_member_read on public.job_results
for select to authenticated using (brain_private.has_project_role(project_id, 'viewer'));
create policy verifications_member_read on public.verifications
for select to authenticated using (brain_private.has_project_role(project_id, 'viewer'));
create policy contributions_member_read on public.contributions
for select to authenticated using (brain_private.has_project_role(project_id, 'viewer'));
create policy reward_events_member_read on public.reward_events
for select to authenticated using (brain_private.has_project_role(project_id, 'viewer'));
create policy reward_accounts_member_read on public.reward_accounts
for select to authenticated using (brain_private.has_project_role(project_id, 'viewer'));

grant select on public.data_sources, public.data_objects, public.memory_units,
  public.context_packs, public.improvement_campaigns,
  public.satisfaction_decisions, public.compute_nodes, public.compute_jobs,
  public.job_results, public.verifications, public.contributions,
  public.reward_events, public.reward_accounts to authenticated;

grant all on public.data_sources, public.data_objects, public.memory_units,
  public.context_packs, public.improvement_campaigns,
  public.satisfaction_decisions, public.compute_nodes, public.compute_jobs,
  public.job_results, public.verifications, public.contributions,
  public.reward_events, public.reward_accounts to service_role;
