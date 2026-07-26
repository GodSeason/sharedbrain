import fs from "node:fs/promises";
import path from "node:path";
import { createId, nowIso } from "./ids.mjs";

const LOCK_TIMEOUT_MS = 180000;
const LOCK_STALE_MS = 120000;
const LOCK_HEARTBEAT_MS = 5000;
const LOCK_RETRYABLE_ERRORS = new Set([
  "EEXIST",
  "EPERM",
  "EBUSY",
  "EACCES"
]);

const COLLECTIONS = [
  "projects",
  "memberships",
  "runs",
  "turns",
  "tasks",
  "knowledge",
  "artifacts",
  "approvals",
  "deployments",
  "jobs",
  "kill_switches",
  "usage",
  "usage_events",
  "budget_reservations",
  "workflows",
  "automation_policies",
  "provider_credentials",
  "cloud_model_accounts",
  "moe_policies",
  "model_invocations",
  "context_exports",
  "capture_sources",
  "capture_sessions",
  "capture_cursors",
  "capture_requests",
  "graph_nodes",
  "graph_edges",
  "agent_terminals",
  "project_coordinators",
  "handoffs",
  "model_registry",
  "data_sources",
  "data_objects",
  "memory_units",
  "context_packs",
  "improvement_campaigns",
  "satisfaction_decisions",
  "compute_nodes",
  "compute_jobs",
  "job_checkpoints",
  "job_results",
  "verifications",
  "contributions",
  "reward_events",
  "reward_accounts",
  "live_profiles",
  "device_consents",
  "pairing_sessions",
  "workspace_snapshots",
  "node_heartbeats",
  "operational_profiles",
  "context_deliveries",
  "memory_policy_events",
  "campaign_agents",
  "campaign_versions",
  "resource_policies",
  "work_receipts",
  "verifier_assignments",
  "reward_blocks",
  "reward_allocations",
  "telemetry_events",
  "workspace_patch_proposals",
  "workspace_terminal_sessions",
  "release_channels"
];

function emptyState() {
  return Object.fromEntries(COLLECTIONS.map((name) => [name, []]));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code !== "ESRCH";
  }
}

export class FileStore {
  constructor(config) {
    this.config = config;
    this.writeChain = Promise.resolve();
    this.lockPath = `${this.config.statePath}.lock`;
  }

  async init() {
    await fs.mkdir(path.dirname(this.config.statePath), { recursive: true });
    try {
      await fs.access(this.config.statePath);
    } catch {
      const release = await this.#acquireLock();
      try {
        try {
          await fs.access(this.config.statePath);
        } catch {
          await this.#write(emptyState());
        }
      } finally {
        await release();
      }
    }
  }

  async #read() {
    await this.init();
    const raw = await fs.readFile(this.config.statePath, "utf8");
    const parsed = JSON.parse(raw);
    for (const collection of COLLECTIONS) {
      parsed[collection] ??= [];
    }
    return parsed;
  }

  async #write(state) {
    await fs.mkdir(path.dirname(this.config.statePath), { recursive: true });
    const temporary = `${this.config.statePath}.${process.pid}.tmp`;
    await fs.writeFile(temporary, JSON.stringify(state, null, 2), "utf8");
    let lastError;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      try {
        await fs.rename(temporary, this.config.statePath);
        return;
      } catch (error) {
        lastError = error;
        if (!["EPERM", "EBUSY", "EACCES"].includes(error.code)) throw error;
        await sleep(25 * (attempt + 1));
      }
    }
    throw lastError;
  }

  async #readLock() {
    try {
      return JSON.parse(await fs.readFile(this.lockPath, "utf8"));
    } catch {
      return null;
    }
  }

  async #removeOwnedLock(token) {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const lock = await this.#readLock();
      if (!lock || lock.token !== token) return;
      try {
        await fs.rm(this.lockPath);
        return;
      } catch (error) {
        if (error.code === "ENOENT") return;
        if (!LOCK_RETRYABLE_ERRORS.has(error.code)) throw error;
        await sleep(25 * (attempt + 1));
      }
    }
    throw new Error(`Could not release state lock: ${this.lockPath}`);
  }

  async #acquireLock(timeoutMs = LOCK_TIMEOUT_MS) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      try {
        const token = `${process.pid}-${Date.now()}-${Math.random()
          .toString(16)
          .slice(2)}`;
        const handle = await fs.open(this.lockPath, "wx");
        try {
          await handle.writeFile(
            JSON.stringify({
              pid: process.pid,
              token,
              created_at: nowIso()
            }),
            "utf8"
          );
        } catch (error) {
          await handle.close().catch(() => {});
          await fs.rm(this.lockPath, { force: true }).catch(() => {});
          throw error;
        }
        let heartbeatWork = Promise.resolve();
        const heartbeat = setInterval(() => {
          heartbeatWork = heartbeatWork
            .then(async () => {
              const lock = await this.#readLock();
              if (lock?.token !== token) return;
              const timestamp = new Date();
              await fs.utimes(this.lockPath, timestamp, timestamp);
            })
            .catch(() => {});
        }, LOCK_HEARTBEAT_MS);
        heartbeat.unref();
        return async () => {
          clearInterval(heartbeat);
          await heartbeatWork.catch(() => {});
          await handle.close();
          await this.#removeOwnedLock(token);
        };
      } catch (error) {
        if (!LOCK_RETRYABLE_ERRORS.has(error.code)) throw error;
        try {
          const stat = await fs.stat(this.lockPath);
          const lock = await this.#readLock();
          const ageMs = Date.now() - stat.mtimeMs;
          const ownerIsDead = lock?.pid && !isProcessAlive(Number(lock.pid));
          if (
            ageMs > LOCK_STALE_MS ||
            (ownerIsDead && ageMs > LOCK_HEARTBEAT_MS)
          ) {
            await fs.rm(this.lockPath, { force: true });
            continue;
          }
        } catch {}
        await sleep(25);
      }
    }
    throw new Error(`Timed out waiting for state lock: ${this.lockPath}`);
  }

  async transaction(mutator) {
    const operation = this.writeChain.then(async () => {
      await this.init();
      const release = await this.#acquireLock();
      try {
        const state = await this.#read();
        const result = await mutator(state);
        await this.#write(state);
        return result;
      } finally {
        await release();
      }
    });
    this.writeChain = operation.catch(() => {});
    return operation;
  }

  async list(collection, predicate = () => true) {
    const state = await this.#read();
    if (!COLLECTIONS.includes(collection)) {
      throw new Error(`Unknown collection: ${collection}`);
    }
    return state[collection].filter(predicate);
  }

  async get(collection, id) {
    const rows = await this.list(collection, (row) => row.id === id);
    return rows[0] ?? null;
  }

  async create(collection, input, prefix = collection.slice(0, 3)) {
    return this.transaction((state) => {
      if (!COLLECTIONS.includes(collection)) {
        throw new Error(`Unknown collection: ${collection}`);
      }
      const row = {
        id: input.id ?? createId(prefix),
        created_at: input.created_at ?? nowIso(),
        updated_at: input.updated_at ?? nowIso(),
        ...input
      };
      if (state[collection].some((existing) => existing.id === row.id)) {
        throw new Error(`${collection} id already exists: ${row.id}`);
      }
      state[collection].push(row);
      return row;
    });
  }

  async createMany(collection, inputs, prefix = collection.slice(0, 3)) {
    return this.transaction((state) => {
      if (!COLLECTIONS.includes(collection)) {
        throw new Error(`Unknown collection: ${collection}`);
      }
      const rows = inputs.map((input) => ({
        id: input.id ?? createId(prefix),
        created_at: input.created_at ?? nowIso(),
        updated_at: input.updated_at ?? nowIso(),
        ...input
      }));
      const existing = new Set(state[collection].map((row) => row.id));
      for (const row of rows) {
        if (existing.has(row.id)) {
          throw new Error(`${collection} id already exists: ${row.id}`);
        }
        existing.add(row.id);
      }
      state[collection].push(...rows);
      return rows;
    });
  }

  async update(collection, id, patch) {
    return this.transaction((state) => {
      const index = state[collection].findIndex((row) => row.id === id);
      if (index < 0) throw new Error(`${collection} not found: ${id}`);
      state[collection][index] = {
        ...state[collection][index],
        ...patch,
        id,
        updated_at: nowIso()
      };
      return state[collection][index];
    });
  }

  async updateMany(collection, patches) {
    return this.transaction((state) => {
      const byId = new Map(patches.map((entry) => [entry.id, entry.patch]));
      const updated = [];
      state[collection] = state[collection].map((row) => {
        const patch = byId.get(row.id);
        if (!patch) return row;
        const next = { ...row, ...patch, id: row.id, updated_at: nowIso() };
        updated.push(next);
        return next;
      });
      if (updated.length !== byId.size) {
        throw new Error(`One or more ${collection} rows were not found`);
      }
      return updated;
    });
  }

  async upsert(collection, matcher, input, prefix) {
    const rows = await this.list(collection, matcher);
    if (rows[0]) return this.update(collection, rows[0].id, input);
    return this.create(collection, input, prefix);
  }

  async remove(collection, predicate) {
    return this.transaction((state) => {
      if (!COLLECTIONS.includes(collection)) {
        throw new Error(`Unknown collection: ${collection}`);
      }
      const removed = state[collection].filter(predicate);
      state[collection] = state[collection].filter((row) => !predicate(row));
      return removed;
    });
  }
}
