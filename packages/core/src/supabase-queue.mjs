export class SupabaseQueue {
  constructor(config, eventBus) {
    this.config = config;
    this.eventBus = eventBus;
  }

  async #rpc(name, body) {
    const response = await fetch(
      `${this.config.supabaseUrl}/rest/v1/rpc/${name}`,
      {
        method: "POST",
        headers: {
          apikey: this.config.supabaseServiceKey,
          authorization: `Bearer ${this.config.supabaseServiceKey}`,
          "content-type": "application/json"
        },
        body: JSON.stringify(body)
      }
    );
    const text = await response.text();
    const payload = text ? JSON.parse(text) : null;
    if (!response.ok) {
      throw new Error(payload?.message ?? `Supabase RPC ${response.status}`);
    }
    return payload;
  }

  async enqueue(input) {
    const job = await this.#rpc("brain_enqueue_job", { job: input });
    await this.eventBus.publish("job.queued", job);
    return job;
  }

  async lease(workerId, visibilityMs = 60000) {
    return this.#rpc("brain_lease_job", {
      worker_id: workerId,
      visibility_seconds: Math.ceil(visibilityMs / 1000)
    });
  }

  async heartbeat(jobId, workerId, visibilityMs = 60000) {
    return this.#rpc("brain_heartbeat_job", {
      job_id: jobId,
      worker_id: workerId,
      visibility_seconds: Math.ceil(visibilityMs / 1000)
    });
  }

  async complete(jobId, workerId, result = {}) {
    const job = await this.#rpc("brain_complete_job", {
      job_id: jobId,
      worker_id: workerId,
      result
    });
    await this.eventBus.publish("job.completed", job);
    return job;
  }

  async release(jobId, workerId, delayMs = 1000) {
    return this.#rpc("brain_release_job", {
      job_id: jobId,
      worker_id: workerId,
      delay_seconds: Math.max(1, Math.ceil(delayMs / 1000))
    });
  }

  async fail(jobId, workerId, error) {
    const job = await this.#rpc("brain_fail_job", {
      job_id: jobId,
      worker_id: workerId,
      error_message: String(error?.stack ?? error)
    });
    await this.eventBus.publish(
      job.status === "dead" ? "job.dead" : "job.retry",
      job
    );
    return job;
  }

  async compactCompleted() {
    return { removed: 0, kept: 0, managed_by: "pgmq" };
  }
}
