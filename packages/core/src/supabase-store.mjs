import { createId, nowIso } from "./ids.mjs";

const TABLES = {
  projects: "projects",
  memberships: "project_memberships",
  runs: "runs",
  turns: "turns",
  tasks: "tasks",
  knowledge: "knowledge_items",
  artifacts: "artifacts",
  approvals: "approvals",
  deployments: "deployments",
  kill_switches: "kill_switches",
  usage: "usage_daily",
  usage_events: "usage_events",
  budget_reservations: "budget_reservations",
  workflows: "workflows",
  automation_policies: "automation_policies",
  provider_credentials: "provider_credentials",
  capture_sources: "capture_sources",
  capture_sessions: "capture_sessions",
  capture_cursors: "capture_cursors",
  capture_requests: "capture_requests",
  graph_nodes: "graph_nodes",
  graph_edges: "graph_edges",
  agent_terminals: "agent_terminals",
  project_coordinators: "project_coordinators",
  handoffs: "handoffs",
  model_registry: "model_registry",
  data_sources: "data_sources",
  data_objects: "data_objects",
  memory_units: "memory_units",
  context_packs: "context_packs",
  improvement_campaigns: "improvement_campaigns",
  satisfaction_decisions: "satisfaction_decisions",
  compute_nodes: "compute_nodes",
  compute_jobs: "compute_jobs",
  job_results: "job_results",
  verifications: "verifications",
  contributions: "contributions",
  reward_events: "reward_events",
  reward_accounts: "reward_accounts",
  live_profiles: "live_profiles",
  device_consents: "device_consents",
  pairing_sessions: "pairing_sessions",
  workspace_snapshots: "workspace_snapshots",
  node_heartbeats: "node_heartbeats",
  operational_profiles: "operational_profiles",
  context_deliveries: "context_deliveries",
  memory_policy_events: "memory_policy_events",
  campaign_agents: "campaign_agents",
  campaign_versions: "campaign_versions",
  resource_policies: "resource_policies",
  work_receipts: "work_receipts",
  verifier_assignments: "verifier_assignments",
  reward_blocks: "reward_blocks",
  reward_allocations: "reward_allocations",
  telemetry_events: "telemetry_events",
  release_channels: "release_channels"
};

export class SupabaseStore {
  constructor(config) {
    this.config = config;
    if (!config.supabaseUrl || !config.supabaseServiceKey) {
      throw new Error(
        "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required for cloud storage"
      );
    }
  }

  async init() {
    await this.list("projects");
  }

  async #request(path, options = {}) {
    const response = await fetch(`${this.config.supabaseUrl}/rest/v1/${path}`, {
      ...options,
      headers: {
        apikey: this.config.supabaseServiceKey,
        authorization: `Bearer ${this.config.supabaseServiceKey}`,
        "content-type": "application/json",
        prefer: "return=representation",
        ...(options.headers ?? {})
      }
    });
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;
    if (!response.ok) {
      throw new Error(data?.message ?? `Supabase HTTP ${response.status}`);
    }
    return data;
  }

  #table(collection) {
    const table = TABLES[collection];
    if (!table) throw new Error(`Unsupported Supabase collection: ${collection}`);
    return table;
  }

  async list(collection, predicate = () => true) {
    const rows = await this.#request(`${this.#table(collection)}?select=*`);
    return rows.filter(predicate);
  }

  async get(collection, id) {
    const rows = await this.#request(
      `${this.#table(collection)}?id=eq.${encodeURIComponent(id)}&select=*&limit=1`
    );
    return rows[0] ?? null;
  }

  async create(collection, input, prefix = collection.slice(0, 3)) {
    const row = {
      id: input.id ?? createId(prefix),
      created_at: input.created_at ?? nowIso(),
      updated_at: input.updated_at ?? nowIso(),
      ...input
    };
    const rows = await this.#request(this.#table(collection), {
      method: "POST",
      body: JSON.stringify(row)
    });
    return rows[0];
  }

  async update(collection, id, patch) {
    const rows = await this.#request(
      `${this.#table(collection)}?id=eq.${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ ...patch, updated_at: nowIso() })
      }
    );
    if (!rows[0]) throw new Error(`${collection} not found: ${id}`);
    return rows[0];
  }

  async upsert(collection, matcher, input, prefix) {
    const rows = await this.list(collection, matcher);
    if (rows[0]) return this.update(collection, rows[0].id, input);
    return this.create(collection, input, prefix);
  }

  async remove(collection, predicate) {
    const rows = await this.list(collection, predicate);
    for (const row of rows) {
      await this.#request(
        `${this.#table(collection)}?id=eq.${encodeURIComponent(row.id)}`,
        { method: "DELETE" }
      );
    }
    return rows;
  }

  async rpc(name, body) {
    return this.#request(`rpc/${name}`, {
      method: "POST",
      body: JSON.stringify(body)
    });
  }
}
