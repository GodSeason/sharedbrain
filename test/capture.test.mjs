import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { CaptureService } from "../packages/core/src/capture-service.mjs";
import { EventBus } from "../packages/core/src/event-bus.mjs";
import { FileStore } from "../packages/core/src/file-store.mjs";
import { MarkdownArchive } from "../packages/core/src/markdown-archive.mjs";

async function fixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sharedbrain-capture-"));
  const config = {
    root,
    localAdmin: "local-admin",
    statePath: path.join(root, ".sharedbrain", "state.json"),
    eventsPath: path.join(root, ".sharedbrain", "events.jsonl"),
    projectsPath: path.join(root, "projects"),
    sharedPath: path.join(root, "shared"),
    generatedPath: path.join(root, "system", "generated"),
    claudeProjectsPath: path.join(root, "Claude Projects"),
    captureClassificationReserveUsd: 0.05,
    automationPilotProjects: new Set(["sharedbrain"])
  };
  const store = new FileStore(config);
  await store.init();
  await store.create("projects", {
    id: "sharedbrain",
    name: "SharedBrain",
    working_directory: root,
    context_directory: path.join(root, "projects", "sharedbrain"),
    budget_per_run_usd: 1,
    budget_per_day_usd: 5
  });
  await fs.mkdir(path.join(root, "projects", "sharedbrain", "runs"), {
    recursive: true
  });
  const events = new EventBus(config);
  const services = {
    config,
    store,
    events,
    archive: new MarkdownArchive(config),
    dashboard: { write: async () => null },
    gitScheduler: { schedule() {} },
    workflows: { triggerTask: async () => null },
    ledger: {
      reserve: async () => {
        throw new Error("provider unavailable");
      },
      release: async () => null
    },
    models: { complete: async () => null }
  };
  const capture = new CaptureService(services);
  return { root, config, store, capture };
}

test("capture ingestion is idempotent and archives only visible turns", async (t) => {
  const { root, store, capture } = await fixture();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const batch = {
    source: "test-client",
    session: {
      id: "session-1",
      title: "Visible chat",
      cwd: root,
      model: "test-model"
    },
    turns: [
      {
        id: "user-1",
        role: "user",
        content: "Explique este projeto.",
        created_at: "2026-06-08T00:00:00.000Z"
      },
      {
        id: "reasoning-1",
        role: "reasoning",
        content: "private chain of thought",
        created_at: "2026-06-08T00:00:01.000Z"
      },
      {
        id: "assistant-1",
        role: "assistant",
        content: "Resposta visível.",
        execution_summary: "Tools: Read",
        created_at: "2026-06-08T00:00:02.000Z"
      }
    ]
  };
  const first = await capture.ingest(batch, { historical: true });
  const second = await capture.ingest(batch, { historical: true });
  assert.equal(first.turns.length, 2);
  assert.equal(second.turns.length, 0);
  assert.equal((await store.list("turns")).length, 2);
  const state = await fs.readFile(path.join(root, ".sharedbrain", "state.json"), "utf8");
  assert.doesNotMatch(state, /private chain of thought/);
  const archived = await fs.readFile(first.turns[1].archive_path, "utf8");
  assert.match(archived, /capture_source: test-client/);
  assert.match(archived, /Tools: Read/);
});

test("historical actionable prompts create review tasks without execution", async (t) => {
  const { root, store, capture } = await fixture();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await capture.ingest(
    {
      source: "test-client",
      session: { id: "session-2", cwd: root, title: "Old chat" },
      turns: [
        {
          id: "user-2",
          role: "user",
          content: "Implemente uma nova tela para o painel.",
          created_at: "2026-05-01T00:00:00.000Z"
        }
      ]
    },
    { historical: true }
  );
  const tasks = await store.list("tasks");
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].status, "review");
  assert.equal(tasks[0].historical, true);
  assert.equal((await store.list("workflows")).length, 0);
});

test("unknown Claude Projects folders become isolated active projects", async (t) => {
  const { root, config, store, capture } = await fixture();
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const cwd = path.join(config.claudeProjectsPath, "Novo Produto");
  await fs.mkdir(cwd, { recursive: true });
  const result = await capture.ingest(
    {
      source: "test-client",
      session: { id: "session-3", cwd, title: "New project" },
      turns: [{ id: "user-3", role: "user", content: "Contexto inicial." }]
    },
    { historical: true }
  );
  assert.equal(result.project.id, "novo-produto");
  assert.equal((await store.get("projects", "novo-produto")).status, "active");
  assert.equal(result.turns[0].project_id, "novo-produto");
  const catalog = path.join(
    root,
    "projects",
    "sharedbrain",
    "knowledge",
    "project-catalog-novo-produto.md"
  );
  assert.equal((await fs.stat(catalog)).isFile(), true);
});

test("capture migration enables RLS and keeps internal control tables private", async () => {
  const migration = await fs.readFile(
    path.resolve(
      import.meta.dirname,
      "../supabase/migrations/20260608030000_universal_capture_bridge.sql"
    ),
    "utf8"
  );
  for (const table of [
    "capture_sources",
    "capture_sessions",
    "capture_cursors",
    "capture_requests"
  ]) {
    assert.match(
      migration,
      new RegExp(`alter table public\\.${table} enable row level security`)
    );
  }
  assert.match(migration, /capture_sessions_member_read/);
  assert.match(migration, /grant all on table public\.capture_cursors to service_role/);
  assert.doesNotMatch(
    migration,
    /grant [^\n]*public\.capture_cursors[^\n]*authenticated/
  );
});
