import fs from "node:fs/promises";
import path from "node:path";
import { createId, nowIso } from "./ids.mjs";
import { redactSecrets } from "./redact.mjs";

export class EventBus {
  constructor(config) {
    this.config = config;
    this.listeners = new Set();
    this.delivered = new Set();
    this.offset = 0;
    this.poller = null;
  }

  async publish(type, payload) {
    const redacted = redactSecrets(
      typeof payload === "string" ? payload : JSON.stringify(payload)
    );
    const event = {
      id: createId("evt"),
      type,
      created_at: nowIso(),
      payload: typeof payload === "string" ? redacted : JSON.parse(redacted)
    };
    await fs.mkdir(path.dirname(this.config.eventsPath), { recursive: true });
    await fs.appendFile(
      this.config.eventsPath,
      `${JSON.stringify(event)}\n`,
      "utf8"
    );
    this.#dispatch(event);
    return event;
  }

  subscribe(listener) {
    this.listeners.add(listener);
    this.#startPolling();
    return () => {
      this.listeners.delete(listener);
      if (!this.listeners.size && this.poller) {
        clearInterval(this.poller);
        this.poller = null;
      }
    };
  }

  #dispatch(event) {
    if (!event?.id || this.delivered.has(event.id)) return;
    this.delivered.add(event.id);
    if (this.delivered.size > 2000) {
      this.delivered.delete(this.delivered.values().next().value);
    }
    for (const listener of this.listeners) listener(event);
  }

  async #poll() {
    let handle;
    try {
      handle = await fs.open(this.config.eventsPath, "r");
      const stat = await handle.stat();
      if (stat.size < this.offset) this.offset = 0;
      if (stat.size === this.offset) return;
      const size = stat.size - this.offset;
      const buffer = Buffer.alloc(size);
      await handle.read(buffer, 0, size, this.offset);
      this.offset = stat.size;
      for (const line of buffer.toString("utf8").split(/\r?\n/)) {
        if (!line.trim()) continue;
        try {
          this.#dispatch(JSON.parse(line));
        } catch {}
      }
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    } finally {
      await handle?.close().catch(() => {});
    }
  }

  async #startPolling() {
    if (this.poller) return;
    try {
      this.offset = (await fs.stat(this.config.eventsPath)).size;
    } catch {
      this.offset = 0;
    }
    this.poller = setInterval(() => this.#poll().catch(() => {}), 500);
  }
}
