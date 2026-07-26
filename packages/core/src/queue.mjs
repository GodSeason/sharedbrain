import fs from "node:fs/promises";
import path from "node:path";
import { nowIso } from "./ids.mjs";

export class DurableQueue {
  constructor(store, config, eventBus) {
    this.store = store;
    this.config = config;
    this.eventBus = eventBus;
  }

  async enqueue(input) {
    if (input.idempotency_key) {
      const existing = await this.store.list(
        "jobs",
        (job) =>
          job.idempotency_key === input.idempotency_key &&
          !["dead", "cancelled"].includes(job.status)
      );
      if (existing[0]) return existing[0];
    }
    const job = await this.store.create(
      "jobs",
      {
        project_id: input.project_id,
        type: input.type,
        payload: input.payload ?? {},
        idempotency_key: input.idempotency_key ?? null,
        status: "queued",
        priority: Number(input.priority ?? 50),
        attempts: 0,
        max_attempts: input.max_attempts ?? 3,
        available_at: input.available_at ?? nowIso(),
        lease_owner: null,
        lease_until: null,
        heartbeat_at: null
      },
      "job"
    );
    await this.eventBus.publish("job.queued", job);
    return job;
  }

  async lease(workerId, visibilityMs = 60000) {
    return this.store.transaction((state) => {
      const now = Date.now();
      const job = state.jobs
        .filter(
          (candidate) =>
            (candidate.status === "queued" ||
              (candidate.status === "leased" &&
                Date.parse(candidate.lease_until ?? 0) <= now)) &&
            Date.parse(candidate.available_at) <= now
        )
        .sort(
          (a, b) =>
            Number(b.priority ?? 50) - Number(a.priority ?? 50) ||
            a.available_at.localeCompare(b.available_at) ||
            a.created_at.localeCompare(b.created_at)
        )[0];
      if (!job) return null;
      job.status = "leased";
      job.lease_owner = workerId;
      job.lease_until = new Date(now + visibilityMs).toISOString();
      job.heartbeat_at = nowIso();
      job.attempts += 1;
      job.updated_at = nowIso();
      return structuredClone(job);
    });
  }

  async heartbeat(jobId, workerId, visibilityMs = 60000) {
    const job = await this.store.get("jobs", jobId);
    if (!job || job.lease_owner !== workerId || job.status !== "leased") {
      throw new Error("Invalid job lease");
    }
    return this.store.update("jobs", jobId, {
      heartbeat_at: nowIso(),
      lease_until: new Date(Date.now() + visibilityMs).toISOString()
    });
  }

  async complete(jobId, workerId, result = {}) {
    const job = await this.store.get("jobs", jobId);
    if (!job || job.lease_owner !== workerId) throw new Error("Invalid job lease");
    const completed = await this.store.update("jobs", jobId, {
      status: "completed",
      result,
      lease_owner: null,
      lease_until: null,
      completed_at: nowIso()
    });
    await this.eventBus.publish("job.completed", completed);
    return completed;
  }

  async release(jobId, workerId, delayMs = 1000) {
    const job = await this.store.get("jobs", jobId);
    if (!job || job.lease_owner !== workerId) throw new Error("Invalid job lease");
    return this.store.update("jobs", jobId, {
      status: "queued",
      lease_owner: null,
      lease_until: null,
      available_at: new Date(Date.now() + delayMs).toISOString()
    });
  }

  async fail(jobId, workerId, error) {
    const job = await this.store.get("jobs", jobId);
    if (!job || job.lease_owner !== workerId) throw new Error("Invalid job lease");
    const dead = job.attempts >= job.max_attempts;
    const updated = await this.store.update("jobs", jobId, {
      status: dead ? "dead" : "queued",
      last_error: String(error?.stack ?? error),
      lease_owner: null,
      lease_until: null,
      available_at: new Date(
        Date.now() + Math.min(60000, 1000 * 2 ** job.attempts)
      ).toISOString()
    });
    if (dead) {
      await fs.mkdir(path.dirname(this.config.deadLetterPath), {
        recursive: true
      });
      await fs.appendFile(
        this.config.deadLetterPath,
        `${JSON.stringify(updated)}\n`,
        "utf8"
      );
    }
    await this.eventBus.publish(dead ? "job.dead" : "job.retry", updated);
    return updated;
  }

  async compactCompleted({ keep = 50 } = {}) {
    const completed = (await this.store.list(
      "jobs",
      (job) => job.status === "completed"
    )).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    const removable = new Set(completed.slice(keep).map((job) => job.id));
    if (!removable.size) return { removed: 0, kept: completed.length };
    const removed = await this.store.remove(
      "jobs",
      (job) => removable.has(job.id)
    );
    return {
      removed: removed.length,
      kept: completed.length - removed.length,
      by_type: Object.fromEntries(
        [...new Set(removed.map((job) => job.type))].map((type) => [
          type,
          removed.filter((job) => job.type === type).length
        ])
      ),
      compacted_at: nowIso()
    };
  }
}
