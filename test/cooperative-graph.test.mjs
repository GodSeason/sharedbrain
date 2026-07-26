import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { EventBus } from "../packages/core/src/event-bus.mjs";
import { FileStore } from "../packages/core/src/file-store.mjs";
import { validatePlan } from "../packages/core/src/graph-orchestrator.mjs";
import { DurableQueue } from "../packages/core/src/queue.mjs";
import { VoiceTreeClient } from "../packages/core/src/voicetree-client.mjs";
import { WorkflowService } from "../packages/core/src/workflow-service.mjs";

async function fixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sharedbrain-graph-"));
  const config = {
    root,
    statePath: path.join(root, ".sharedbrain", "state.json"),
    stateLockPath: path.join(root, ".sharedbrain", "state.lock"),
    eventsPath: path.join(root, ".sharedbrain", "events.jsonl"),
    deadLetterPath: path.join(root, ".sharedbrain", "dead-letter.jsonl"),
    projectsPath: path.join(root, "projects"),
    sharedPath: path.join(root, "shared"),
    automationPilotProjects: new Set(["sharedbrain", "voicetree"]),
    defaultAutomationRunBudgetUsd: 5,
    graphMaxAgents: 12,
    graphMaxDepth: 5
  };
  const store = new FileStore(config);
  await store.init();
  const events = new EventBus(config);
  const queue = new DurableQueue(store, config, events);
  await store.create("projects", {
    id: "sharedbrain",
    name: "SharedBrain",
    working_directory: root,
    budget_per_run_usd: 5,
    budget_per_day_usd: 15
  });
  await store.create("automation_policies", {
    project_id: "sharedbrain",
    enabled: true,
    graph_enabled: true
  });
  return { root, config, store, events, queue };
}

test("cooperative tasks enqueue one graph plan and preserve the DAG contract", async (t) => {
  const { root, config, store, events, queue } = await fixture();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const tasksRoot = path.join(config.projectsPath, "sharedbrain", "tasks");
  await fs.mkdir(tasksRoot, { recursive: true });
  const taskPath = path.join(tasksRoot, "cooperative.md");
  const markdown = `---
project_id: sharedbrain
type: task
status: ready
automation: cooperative
objective: "Implement the cooperative graph"
acceptance_criteria:
  - "DAG is persisted"
  - "Agents are isolated"
depends_on: []
capabilities:
  - code
  - tests
priority: normal
max_cost_usd: 5
coordinator: project
---
# Cooperative graph
`;
  await fs.writeFile(taskPath, markdown, "utf8");
  const workflows = new WorkflowService(
    config,
    store,
    queue,
    events,
    { write: async () => null },
    { schedule() {} }
  );
  const first = await workflows.triggerTask(taskPath);
  await fs.writeFile(taskPath, markdown, "utf8");
  const second = await workflows.triggerTask(taskPath);
  assert.equal(first.id, second.id);
  assert.equal(first.mode, "cooperative");
  assert.equal(
    (await store.list("jobs", (job) => job.type === "graph.workflow.plan")).length,
    1
  );
});

test("DAG validation rejects cycles and competing writers", () => {
  const config = { graphMaxAgents: 12, graphMaxDepth: 5 };
  const valid = validatePlan({
    nodes: [
      { key: "research", kind: "research", depends_on: [] },
      { key: "delivery", kind: "delivery", capabilities: ["code"], depends_on: ["research"] },
      { key: "review", kind: "review", depends_on: ["delivery"] }
    ]
  }, config);
  assert.equal(valid.length, 3);

  assert.throws(() => validatePlan({
    nodes: [
      { key: "a", depends_on: ["b"] },
      { key: "b", depends_on: ["a"] },
      { key: "review", kind: "review", depends_on: ["a"] }
    ]
  }, config), /cyclic/i);

  assert.throws(() => validatePlan({
    nodes: [
      { key: "a", capabilities: ["code"] },
      { key: "b", capabilities: ["write"] },
      { key: "review", kind: "review", depends_on: ["a"] }
    ]
  }, config), /write-capable/i);
});

test("VoiceTree RPC uses authentication and spawns the exact safe agent command", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "voicetree-rpc-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const metadata = path.join(root, ".voicetree");
  await fs.mkdir(metadata, { recursive: true });
  await fs.writeFile(path.join(metadata, "auth-token"), "test-token\n", "utf8");
  await fs.writeFile(path.join(metadata, "rpc.port"), "41337\n", "utf8");
  const requests = [];
  const client = new VoiceTreeClient({
    root,
    voicetreeProjectPath: root,
    voicetreeDaemonUrl: ""
  }, async (url, options) => {
    requests.push({ url, options, body: JSON.parse(options.body) });
    return {
      ok: true,
      json: async () => ({ jsonrpc: "2.0", id: 1, result: { terminalId: "term_1" } })
    };
  });
  const result = await client.spawn({
    taskNodeId: "task_1",
    agentCommand: 'codex "$AGENT_PROMPT"',
    spawnDirectory: root
  });
  assert.equal(result.terminalId, "term_1");
  assert.equal(requests[0].url, "http://127.0.0.1:41337/rpc");
  assert.equal(requests[0].options.headers.authorization, "Bearer test-token");
  assert.equal(requests[0].body.method, "spawnTerminalWithContextNode");
  assert.equal(requests[0].body.params.agentCommand, 'codex "$AGENT_PROMPT"');
  assert.equal(requests[0].body.params.taskNodeId, "task_1");
  assert.doesNotMatch(requests[0].body.params.agentCommand, /skip-permissions/);
  await client.metrics();
  assert.equal(requests[1].body.method, "metrics.getSessions");
});
