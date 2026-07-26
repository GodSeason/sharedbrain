import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { BudgetLedger } from "../packages/core/src/budget-ledger.mjs";
import { CredentialStore } from "../packages/core/src/credential-store.mjs";
import { classifyCriticalFiles } from "../packages/core/src/delivery.mjs";
import { EventBus } from "../packages/core/src/event-bus.mjs";
import { FileStore } from "../packages/core/src/file-store.mjs";
import { ModelGateway } from "../packages/core/src/model-gateway.mjs";
import { DurableQueue } from "../packages/core/src/queue.mjs";
import { WorkflowService } from "../packages/core/src/workflow-service.mjs";
import {
  parseFrontmatter,
  updateFrontmatter
} from "../packages/core/src/yaml.mjs";

async function fixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sharedbrain-auto-"));
  const config = {
    root,
    statePath: path.join(root, ".sharedbrain", "state.json"),
    eventsPath: path.join(root, ".sharedbrain", "events.jsonl"),
    deadLetterPath: path.join(root, ".sharedbrain", "dead-letter.jsonl"),
    credentialsPath: path.join(root, ".sharedbrain", "credentials"),
    generatedPath: path.join(root, "system", "generated"),
    projectsPath: path.join(root, "projects"),
    sharedPath: path.join(root, "shared"),
    automationPilotProjects: new Set(["sharedbrain", "voicetree"]),
    defaultAutomationRunBudgetUsd: 1,
    globalBudgetPerDayUsd: 20
  };
  const store = new FileStore(config);
  await store.init();
  const events = new EventBus(config);
  const queue = new DurableQueue(store, config, events);
  return { root, config, store, events, queue };
}

test("frontmatter task contract round-trips deterministically", () => {
  const markdown = `---
project_id: sharedbrain
type: task
status: ready
automation: auto
max_cost_usd: 1
---
# Test task
`;
  const parsed = parseFrontmatter(markdown);
  assert.equal(parsed.attributes.status, "ready");
  assert.equal(parsed.attributes.max_cost_usd, 1);
  const updated = updateFrontmatter(markdown, {
    status: "queued",
    workflow_id: "wfl_1"
  });
  const next = parseFrontmatter(updated);
  assert.equal(next.attributes.status, "queued");
  assert.equal(next.attributes.workflow_id, "wfl_1");
});

test("ordinary notes do not enqueue models and ready tasks enqueue once", async (t) => {
  const { root, config, store, events, queue } = await fixture();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const tasksRoot = path.join(
    config.projectsPath,
    "sharedbrain",
    "tasks"
  );
  await fs.mkdir(tasksRoot, { recursive: true });
  await store.create("projects", {
    id: "sharedbrain",
    name: "SharedBrain",
    budget_per_run_usd: 1,
    budget_per_day_usd: 5
  });
  const workflows = new WorkflowService(
    config,
    store,
    queue,
    events,
    { write: async () => null },
    { schedule() {} }
  );
  const ordinary = path.join(tasksRoot, "ordinary.md");
  await fs.writeFile(ordinary, "# Ordinary note\nNo automation.", "utf8");
  assert.equal(await workflows.triggerTask(ordinary), null);
  assert.equal((await store.list("workflows")).length, 0);

  const taskPath = path.join(tasksRoot, "automatic.md");
  const ready = `---
project_id: sharedbrain
type: task
status: ready
automation: auto
pipeline: organize
depth: normal
priority: normal
max_cost_usd: 1
---
# Automatic task

Organize the project context.
`;
  await fs.writeFile(taskPath, ready, "utf8");
  const first = await workflows.triggerTask(taskPath);
  await fs.writeFile(taskPath, ready, "utf8");
  const second = await workflows.triggerTask(taskPath);
  assert.equal(first.id, second.id);
  assert.equal((await store.list("workflows")).length, 1);
  assert.equal(
    (await store.list("jobs", (job) => job.type === "workflow.execute"))
      .length,
    1
  );

  const invalid = path.join(tasksRoot, "invalid-cost.md");
  await fs.writeFile(
    invalid,
    ready.replace("max_cost_usd: 1", "max_cost_usd: unknown"),
    "utf8"
  );
  await assert.rejects(
    () => workflows.triggerTask(invalid),
    /max_cost_usd must be a positive number/
  );
});

test("budget reservations enforce cumulative workflow and daily limits", async (t) => {
  const { root, config, store, events } = await fixture();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await store.create("projects", {
    id: "sharedbrain",
    name: "SharedBrain",
    budget_per_run_usd: 1,
    budget_per_day_usd: 1
  });
  const ledger = new BudgetLedger(store, config, events);
  const first = await ledger.reserve({
    projectId: "sharedbrain",
    workflowId: "wfl_1",
    model: "brain-fast",
    amountUsd: 0.8,
    maxRunUsd: 1
  });
  await ledger.settle(first.id, {
    provider: "deepseek",
    model: "brain-fast",
    input_tokens: 100,
    output_tokens: 50,
    cost_usd: 0.5
  });
  await ledger.reserve({
    projectId: "sharedbrain",
    workflowId: "wfl_1",
    model: "brain-fast",
    amountUsd: 0.4,
    maxRunUsd: 1
  });
  await assert.rejects(
    () =>
      ledger.reserve({
        projectId: "sharedbrain",
        workflowId: "wfl_1",
        model: "brain-fast",
        amountUsd: 0.11,
        maxRunUsd: 1
      }),
    /Run reservation exceeds budget/
  );
  assert.equal(await ledger.workflowCost("wfl_1"), 0.5);
  const eventLog = await fs.readFile(config.eventsPath, "utf8");
  assert.match(eventLog, /budget\.warning/);
  assert.match(eventLog, /budget\.blocked/);
});

test("completed job retention keeps only the newest entries", async (t) => {
  const { root, store, queue } = await fixture();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (let index = 0; index < 12; index += 1) {
    await store.create("jobs", {
      project_id: "sharedbrain",
      type: "git.sync",
      status: "completed",
      updated_at: new Date(2026, 0, 1, 0, index).toISOString()
    });
  }
  const result = await queue.compactCompleted({ keep: 5 });
  assert.equal(result.removed, 7);
  assert.equal(
    (await store.list("jobs", (job) => job.status === "completed")).length,
    5
  );
});

test("independent file stores serialize concurrent state writes", async (t) => {
  const { root, config } = await fixture();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const first = new FileStore(config);
  const second = new FileStore(config);
  await Promise.all(
    Array.from({ length: 30 }, (_, index) =>
      (index % 2 ? first : second).create("artifacts", {
        id: `art_${index}`,
        project_id: "sharedbrain",
        kind: "test",
        path: `artifact-${index}.txt`
      })
    )
  );
  assert.equal((await first.list("artifacts")).length, 30);
});

test(
  "Windows credentials use DPAPI and never persist the secret in state",
  { skip: process.platform !== "win32" },
  async (t) => {
    const { root, config, store } = await fixture();
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    const credentials = new CredentialStore(config, store);
    const secret = "deepseek-local-test-key-123456";
    await credentials.set("deepseek", secret, "local-admin");
    assert.equal(await credentials.get("deepseek"), secret);
    assert.equal(
      (await fs.readFile(config.statePath, "utf8")).includes(secret),
      false
    );
    await credentials.remove("deepseek");
  }
);

test("critical changes require approval classification", () => {
  assert.deepEqual(
    classifyCriticalFiles([
      "src/app.mjs",
      "supabase/migrations/001.sql",
      "auth/policy.ts"
    ]),
    ["supabase/migrations/001.sql", "auth/policy.ts"]
  );
});

test("workflow and model kill switches stop only their matching execution", async (t) => {
  const { root, config, store, events } = await fixture();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await store.create("projects", {
    id: "sharedbrain",
    name: "SharedBrain",
    budget_per_run_usd: 5,
    budget_per_day_usd: 15
  });
  const policy = new (await import("../packages/core/src/policy.mjs")).PolicyEngine(store);
  await store.create("kill_switches", {
    scope: "model",
    project_id: "sharedbrain",
    model: "brain-deep",
    enabled: true,
    reason: "test"
  });
  await assert.rejects(
    () => policy.assertExecutionAllowed({
      projectId: "sharedbrain",
      workflowId: "wfl_1",
      agent: "deepseek",
      model: "brain-deep"
    }),
    /kill switch/
  );
  await policy.assertExecutionAllowed({
    projectId: "sharedbrain",
    workflowId: "wfl_1",
    agent: "deepseek",
    model: "brain-fast"
  });
  assert.ok(events);
  assert.ok(config);
});

test("LiteLLM health is reported without making a model request", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    return new Response(`"I'm alive!"`, { status: 200 });
  };
  try {
    const gateway = new ModelGateway(
      {
        liteLlmApiKey: "sk-local-test",
        liteLlmBaseUrl: "http://127.0.0.1:4000/v1"
      },
      { get: async () => "unused" }
    );
    assert.deepEqual(await gateway.liteLlmHealth(), {
      configured: true,
      online: true,
      status: 200
    });
    assert.equal(calls[0].url, "http://127.0.0.1:4000/health/liveliness");
    assert.equal(
      calls[0].options.headers.authorization,
      "Bearer sk-local-test"
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Supabase migration declares RLS and service-only budget RPCs", async () => {
  const migration = await fs.readFile(
    path.resolve(
      import.meta.dirname,
      "../supabase/migrations/20260607140521_automatic_workflows.sql"
    ),
    "utf8"
  );
  for (const table of [
    "workflows",
    "automation_policies",
    "budget_reservations",
    "usage_events",
    "provider_credentials"
  ]) {
    assert.match(
      migration,
      new RegExp(`alter table public\\.${table} enable row level security`)
    );
  }
  assert.match(migration, /usage_events is an immutable ledger/);
  assert.match(
    migration,
    /grant execute on function public\.brain_reserve_budget[\s\S]*to service_role/
  );
  assert.doesNotMatch(
    migration,
    /create table public\.provider_credentials[\s\S]*\bsecret\b/
  );
});
