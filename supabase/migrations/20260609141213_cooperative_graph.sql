alter table public.workflows
  drop constraint if exists workflows_status_check;

alter table public.workflows
  add constraint workflows_status_check check (
    status in (
      'draft', 'review', 'ready', 'queued', 'planning', 'decomposed',
      'running', 'reviewing', 'integrating', 'executing', 'validating',
      'delivered', 'blocked', 'failed', 'cancelled'
    )
  ),
  add column if not exists mode text not null default 'single'
    check (mode in ('single', 'cooperative', 'readiness')),
  add column if not exists coordinator text,
  add column if not exists historical boolean not null default false,
  add column if not exists planner_run_id text references public.runs(id) on delete set null,
  add column if not exists graph_node_count integer not null default 0,
  add column if not exists active_graph_node_id text,
  add column if not exists decomposed_at timestamptz,
  add column if not exists running_at timestamptz,
  add column if not exists reviewing_at timestamptz,
  add column if not exists integrating_at timestamptz;

alter table public.tasks
  add column if not exists objective text,
  add column if not exists acceptance_criteria jsonb not null default '[]'::jsonb,
  add column if not exists depends_on jsonb not null default '[]'::jsonb,
  add column if not exists capabilities jsonb not null default '[]'::jsonb;

alter table public.automation_policies
  add column if not exists graph_enabled boolean not null default false,
  add column if not exists max_agents integer not null default 12,
  add column if not exists max_depth integer not null default 5,
  add column if not exists max_refinement_rounds integer not null default 5;

alter table public.kill_switches
  drop constraint if exists kill_switches_scope_check;

alter table public.kill_switches
  add constraint kill_switches_scope_check check (
    scope in ('global', 'project', 'workflow', 'model', 'agent')
  ),
  add column if not exists workflow_id text
    references public.workflows(id) on delete cascade,
  add column if not exists model text;

create table public.graph_nodes (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  workflow_id text not null references public.workflows(id) on delete cascade,
  task_id text references public.tasks(id) on delete set null,
  key text not null,
  sequence integer not null,
  title text not null,
  kind text not null check (
    kind in ('research', 'organize', 'delivery', 'review', 'integrate')
  ),
  agent text not null,
  model text not null,
  objective text not null,
  acceptance_criteria jsonb not null default '[]'::jsonb,
  capabilities jsonb not null default '[]'::jsonb,
  depends_on jsonb not null default '[]'::jsonb,
  depth integer not null default 0,
  status text not null check (
    status in (
      'queued', 'waiting_dependencies', 'running', 'reviewing',
      'integrating', 'validating', 'delivered', 'blocked',
      'failed', 'cancelled'
    )
  ),
  max_cost_usd numeric(12, 6) not null,
  attempts integer not null default 0,
  planner_run_id text references public.runs(id) on delete set null,
  run_id text references public.runs(id) on delete set null,
  note_path text,
  voicetree_node_id text,
  terminal_id text,
  branch text,
  pull_request_url text,
  checks jsonb not null default '[]'::jsonb,
  sources jsonb not null default '[]'::jsonb,
  result text,
  error text,
  refined_context text,
  refinement_round integer not null default 0,
  approval_id text references public.approvals(id) on delete set null,
  started_at timestamptz,
  completed_at timestamptz,
  failed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workflow_id, key)
);

alter table public.workflows
  add constraint workflows_active_graph_node_fk
  foreign key (active_graph_node_id)
  references public.graph_nodes(id) on delete set null;

alter table public.runs
  add column if not exists graph_node_id text
  references public.graph_nodes(id) on delete set null;

create table public.graph_edges (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  workflow_id text not null references public.workflows(id) on delete cascade,
  from_node_id text not null references public.graph_nodes(id) on delete cascade,
  to_node_id text not null references public.graph_nodes(id) on delete cascade,
  kind text not null default 'depends_on',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (from_node_id, to_node_id, kind)
);

create table public.agent_terminals (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  workflow_id text not null references public.workflows(id) on delete cascade,
  graph_node_id text not null references public.graph_nodes(id) on delete cascade,
  terminal_id text not null unique,
  context_node_id text,
  agent text not null,
  status text not null,
  worktree_path text,
  branch text,
  exit_code integer,
  new_nodes jsonb not null default '[]'::jsonb,
  last_seen_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.project_coordinators (
  id text primary key,
  project_id text not null unique
    references public.projects(id) on delete cascade,
  agent text not null default 'codex',
  model text not null default 'brain-code',
  status text not null default 'idle'
    check (status in ('idle', 'busy', 'blocked', 'failed')),
  codex_thread_id text,
  active_turn_id text,
  last_handoff_id text,
  last_completed_at timestamptz,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.handoffs (
  id text primary key,
  project_id text not null references public.projects(id) on delete cascade,
  workflow_id text references public.workflows(id) on delete set null,
  graph_node_id text references public.graph_nodes(id) on delete set null,
  origin_capture_session_id text
    references public.capture_sessions(id) on delete set null,
  origin_source text,
  origin_external_session_id text,
  summary text not null,
  sources jsonb not null default '[]'::jsonb,
  status text not null check (
    status in ('queued', 'processing', 'completed', 'blocked', 'failed')
  ),
  attempts integer not null default 0,
  result_run_id text references public.runs(id) on delete set null,
  result_turn_id text references public.turns(id) on delete set null,
  result text,
  origin_delivery_status text,
  origin_delivery_run_id text references public.runs(id) on delete set null,
  origin_delivery_error text,
  origin_delivered_at timestamptz,
  error text,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.project_coordinators
  add constraint project_coordinators_last_handoff_fk
  foreign key (last_handoff_id)
  references public.handoffs(id) on delete set null;

create table public.model_registry (
  id text primary key,
  provider text not null,
  upstream_model text not null,
  capabilities jsonb not null default '[]'::jsonb,
  route text not null,
  base_url text,
  credential_provider text,
  input_usd_per_million numeric(12, 6),
  output_usd_per_million numeric(12, 6),
  priced boolean not null default false,
  enabled boolean not null default true,
  allowed_projects jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index graph_nodes_workflow_status_idx
  on public.graph_nodes (workflow_id, status, sequence);
create index graph_edges_workflow_idx
  on public.graph_edges (workflow_id);
create index agent_terminals_workflow_status_idx
  on public.agent_terminals (workflow_id, status);
create index handoffs_project_status_idx
  on public.handoffs (project_id, status, created_at);

alter table public.graph_nodes enable row level security;
alter table public.graph_edges enable row level security;
alter table public.agent_terminals enable row level security;
alter table public.project_coordinators enable row level security;
alter table public.handoffs enable row level security;
alter table public.model_registry enable row level security;

create policy graph_nodes_member_read on public.graph_nodes
for select to authenticated
using (brain_private.has_project_role(project_id, 'viewer'));

create policy graph_edges_member_read on public.graph_edges
for select to authenticated
using (brain_private.has_project_role(project_id, 'viewer'));

create policy agent_terminals_member_read on public.agent_terminals
for select to authenticated
using (brain_private.has_project_role(project_id, 'viewer'));

create policy project_coordinators_member_read on public.project_coordinators
for select to authenticated
using (brain_private.has_project_role(project_id, 'viewer'));

create policy handoffs_member_read on public.handoffs
for select to authenticated
using (brain_private.has_project_role(project_id, 'viewer'));

create policy model_registry_authenticated_read on public.model_registry
for select to authenticated
using (enabled = true);

grant select on public.graph_nodes, public.graph_edges,
  public.agent_terminals, public.project_coordinators,
  public.handoffs, public.model_registry to authenticated;

grant all on public.graph_nodes, public.graph_edges,
  public.agent_terminals, public.project_coordinators,
  public.handoffs, public.model_registry to service_role;

update public.projects
set budget_per_run_usd = 5,
    budget_per_day_usd = 15,
    updated_at = now()
where id in ('sharedbrain', 'voicetree');

update public.automation_policies
set graph_enabled = true,
    max_agents = 12,
    max_depth = 5,
    max_refinement_rounds = 5,
    updated_at = now()
where project_id in ('sharedbrain', 'voicetree');

insert into public.model_registry (
  id, provider, upstream_model, capabilities, route, base_url,
  credential_provider, input_usd_per_million,
  output_usd_per_million, priced, enabled
) values
  (
    'brain-fast', 'deepseek', 'deepseek-v4-flash',
    '["classify","plan","organize","review"]'::jsonb,
    'openai-compatible', 'https://api.deepseek.com', 'deepseek',
    0.14, 0.28, true, true
  ),
  (
    'brain-deep', 'deepseek', 'deepseek-v4-pro',
    '["research","plan","review","recovery"]'::jsonb,
    'openai-compatible', 'https://api.deepseek.com', 'deepseek',
    0.435, 0.87, true, true
  ),
  (
    'brain-code', 'openai', 'gpt-5.4',
    '["code","tests","integrate"]'::jsonb,
    'codex-app-server', null, 'litellm',
    2.5, 15, true, true
  )
on conflict (id) do update
set provider = excluded.provider,
    upstream_model = excluded.upstream_model,
    capabilities = excluded.capabilities,
    route = excluded.route,
    base_url = excluded.base_url,
    credential_provider = excluded.credential_provider,
    input_usd_per_million = excluded.input_usd_per_million,
    output_usd_per_million = excluded.output_usd_per_million,
    priced = excluded.priced,
    enabled = excluded.enabled,
    updated_at = now();

alter publication supabase_realtime add table public.graph_nodes;
alter publication supabase_realtime add table public.agent_terminals;
alter publication supabase_realtime add table public.project_coordinators;
alter publication supabase_realtime add table public.handoffs;
