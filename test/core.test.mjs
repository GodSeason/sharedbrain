import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { EventBus } from "../packages/core/src/event-bus.mjs";
import { FileStore } from "../packages/core/src/file-store.mjs";
import { MarkdownArchive } from "../packages/core/src/markdown-archive.mjs";
import { DurableQueue } from "../packages/core/src/queue.mjs";
import {
  containsConcreteSecret,
  containsLikelySecret,
  redactSecrets
} from "../packages/core/src/redact.mjs";
import { SearchService } from "../packages/core/src/search.mjs";

async function fixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sharedbrain-"));
  const config = {
    root,
    statePath: path.join(root, ".sharedbrain", "state.json"),
    eventsPath: path.join(root, ".sharedbrain", "events.jsonl"),
    deadLetterPath: path.join(root, ".sharedbrain", "dead-letter.jsonl"),
    projectsPath: path.join(root, "projects"),
    sharedPath: path.join(root, "shared")
  };
  const store = new FileStore(config);
  await store.init();
  return { root, config, store };
}

test("redacts credentials before persistence", () => {
  const secret = `sk-proj-${"a".repeat(32)}`;
  const envSecret = "STRIPE_SECRET_KEY=sk_live_example_value";
  assert.equal(containsLikelySecret(secret), true);
  assert.equal(redactSecrets(secret).includes(secret), false);
  assert.equal(redactSecrets(envSecret), "STRIPE_SECRET_KEY=[REDACTED]");
  assert.equal(containsConcreteSecret(redactSecrets(envSecret)), false);
  assert.equal(containsConcreteSecret("OPENAI_API_KEY="), false);
  assert.equal(
    containsConcreteSecret("OPENAI_API_KEY=${OPENAI_API_KEY}"),
    false
  );
  assert.equal(containsConcreteSecret(secret), true);
});

test("queue is idempotent and lease-aware", async (t) => {
  const { root, config, store } = await fixture();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const events = new EventBus(config);
  const queue = new DurableQueue(store, config, events);
  const first = await queue.enqueue({
    project_id: "alpha",
    type: "system.run",
    idempotency_key: "same"
  });
  const second = await queue.enqueue({
    project_id: "alpha",
    type: "system.run",
    idempotency_key: "same"
  });
  assert.equal(first.id, second.id);
  const leased = await queue.lease("worker-a");
  assert.equal(leased.id, first.id);
  await assert.rejects(() => queue.complete(first.id, "worker-b"));
  const completed = await queue.complete(first.id, "worker-a", { ok: true });
  assert.equal(completed.status, "completed");
});

test("search never crosses project directories implicitly", async (t) => {
  const { root, config } = await fixture();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(config.projectsPath, "alpha"), { recursive: true });
  await fs.mkdir(path.join(config.projectsPath, "beta"), { recursive: true });
  await fs.mkdir(config.sharedPath, { recursive: true });
  await fs.writeFile(path.join(config.projectsPath, "alpha", "a.md"), "# Alpha\nneedle");
  await fs.writeFile(path.join(config.projectsPath, "beta", "b.md"), "# Beta\nneedle");
  await fs.writeFile(path.join(config.sharedPath, "s.md"), "# Shared\nneedle");
  const hits = await new SearchService(config).search({
    projectId: "alpha",
    query: "needle"
  });
  assert.deepEqual(new Set(hits.map((hit) => hit.project_id)), new Set(["alpha", "shared"]));
  assert.equal(hits.some((hit) => hit.path.includes(`${path.sep}beta${path.sep}`)), false);
});

test("turn archives are immutable and redact visible content", async (t) => {
  const { root, config } = await fixture();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const archive = new MarkdownArchive(config);
  const run = { id: "run_1", agent: "system", model: "test" };
  const turn = {
    id: "turn_1",
    role: "agent",
    sequence: 2,
    content: `token=${"sk-" + "x".repeat(32)}`,
    created_at: "2026-06-07T00:00:00.000Z"
  };
  const file = await archive.writeTurn({ projectId: "alpha", run, turn });
  const first = await fs.readFile(file, "utf8");
  await archive.writeTurn({
    projectId: "alpha",
    run,
    turn: { ...turn, content: "replacement" }
  });
  assert.equal(await fs.readFile(file, "utf8"), first);
  assert.equal(first.includes("sk-"), false);
});
