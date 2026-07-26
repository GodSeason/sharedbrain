import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const repository = path.resolve(import.meta.dirname, "..");

function child(script, env) {
  return spawn(process.execPath, [script], {
    cwd: repository,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  });
}

async function waitFor(check, timeoutMs = 15000) {
  const started = Date.now();
  let lastError;
  while (Date.now() - started < timeoutMs) {
    try {
      return await check();
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  throw lastError ?? new Error("Timed out");
}

test("gateway and worker archive a deterministic run end to end", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sharedbrain-e2e-"));
  const port = 19000 + Math.floor(Math.random() * 1000);
  const env = {
    SHAREDBRAIN_ROOT: root,
    SHAREDBRAIN_PORT: String(port),
    SHAREDBRAIN_HOST: "127.0.0.1",
    SHAREDBRAIN_STORAGE_DRIVER: "file",
    SHAREDBRAIN_GIT_SYNC_DEBOUNCE_MS: "600000"
  };
  await fs.mkdir(path.join(root, "projects", "sharedbrain", "overview"), {
    recursive: true
  });
  await fs.writeFile(
    path.join(root, "projects", "sharedbrain", "overview", "README.md"),
    "# SharedBrain test"
  );
  const { FileStore } = await import("../packages/core/src/file-store.mjs");
  const config = {
    statePath: path.join(root, ".sharedbrain", "state.json")
  };
  const store = new FileStore(config);
  await store.init();
  await store.create("projects", {
    id: "sharedbrain",
    name: "SharedBrain",
    budget_per_run_usd: 10,
    budget_per_day_usd: 50
  });
  await store.create("memberships", {
    user_id: "local-admin",
    project_id: "sharedbrain",
    role: "owner"
  });

  const gateway = child("apps/gateway/server.mjs", env);
  const worker = child("apps/worker/worker.mjs", env);
  t.after(async () => {
    gateway.kill();
    worker.kill();
    await fs.rm(root, { recursive: true, force: true });
  });

  await waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(response.ok, true);
  });

  const queued = await fetch(`http://127.0.0.1:${port}/api/runs`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-sharedbrain-user": "local-admin"
    },
    body: JSON.stringify({
      project_id: "sharedbrain",
      agent: "system",
      prompt: "Execute the deterministic acceptance preview."
    })
  });
  assert.equal(queued.status, 202);
  const { run } = await queued.json();

  const completed = await waitFor(async () => {
    const response = await fetch(
      `http://127.0.0.1:${port}/api/runs/${run.id}`,
      { headers: { "x-sharedbrain-user": "local-admin" } }
    );
    const payload = await response.json();
    assert.equal(payload.run.status, "completed");
    return payload;
  });
  assert.equal(completed.turns.length, 2);
  const archived = completed.turns.find((turn) => turn.role === "agent").archive_path;
  assert.equal((await fs.stat(archived)).isFile(), true);
});
