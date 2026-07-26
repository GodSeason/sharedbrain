import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loadSandboxConfig } from "../packages/core/src/sandbox-config.mjs";
import { SandboxPlatform } from "../packages/core/src/sandbox-platform.mjs";

async function fixture(t, overrides = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sharedbrain-v2-"));
  const workspace = path.join(root, "workspace");
  await fs.mkdir(workspace, { recursive: true });
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const config = loadSandboxConfig({
    root: workspace,
    sandboxRoot: path.join(workspace, ".synthetic-sandbox"),
    ...overrides
  });
  const platform = new SandboxPlatform(config);
  return { root, workspace, config, platform };
}

test("sandbox profile is isolated from env files and corrupted production state", async (t) => {
  const { workspace, config, platform } = await fixture(t);
  await fs.writeFile(
    path.join(workspace, ".env.local"),
    "SHAREDBRAIN_SANDBOX_PORT=9999\nSECRET_TOKEN=must-not-load\n",
    "utf8"
  );
  await fs.mkdir(path.join(workspace, ".sharedbrain"), { recursive: true });
  await fs.writeFile(
    path.join(workspace, ".sharedbrain", "state.json"),
    Buffer.alloc(4096)
  );

  const project = await platform.init();
  assert.equal(config.port, 8790);
  assert.equal(config.syntheticOnly, true);
  assert.equal(config.networkEnabled, false);
  assert.equal(project.id, "sharedbrain-sandbox");
  assert.equal(
    config.statePath.startsWith(path.join(workspace, ".synthetic-sandbox")),
    true
  );
  assert.doesNotMatch(config.statePath, /[\\/]\.sharedbrain[\\/]state\.json$/);
  assert.equal(
    JSON.parse(await fs.readFile(config.statePath, "utf8")).projects.length,
    1
  );
});

test("deterministic executor exposes no host or network primitives", async (t) => {
  const { platform } = await fixture(t);
  assert.deepEqual(
    { ...platform.executor.probe() },
    {
      process: "undefined",
      require: "undefined",
      fetch: "undefined",
      WebSocket: "undefined"
    }
  );
});

test("software scenario compiles quality-preserving context and auditable memory", async (t) => {
  const { config, platform } = await fixture(t);
  const scenario = await platform.generateScenario();
  const context = await platform.compileContext({
    projectId: scenario.project_id,
    query: scenario.objective,
    acceptanceCriteria: scenario.acceptance_criteria
  });
  const catalog = await platform.catalog();

  assert.equal(scenario.sources.length, 5);
  assert.equal(scenario.data_objects.length, 5);
  assert.ok(scenario.memory_units.length >= 15);
  assert.ok(context.compiled_tokens < context.baseline_tokens);
  assert.ok(context.compiled_quality >= context.baseline_quality);
  assert.ok(context.memory_unit_ids.length < scenario.memory_units.length);
  assert.equal(catalog.layers.device.length, 2);
  assert.equal(catalog.layers.tenant.length, 2);
  assert.equal(catalog.layers.global.length, 1);
  assert.equal(context.archive_path.startsWith(config.sandboxRoot), true);

  const promoted = await platform.promoteDataObject(
    catalog.layers.device[0].id,
    "global"
  );
  assert.equal(promoted.layer, "global");
  assert.equal(promoted.promoted_from_id, catalog.layers.device[0].id);
  await assert.rejects(
    () => platform.promoteDataObject(promoted.id, "device"),
    /more private layer/
  );
});

test("campaign distributes useful work, rejects fraud and rewards idempotently", async (t) => {
  const { platform } = await fixture(t);
  const first = await platform.runDemo();
  const malicious = (
    await platform.store.list(
      "compute_nodes",
      (row) => row.behavior === "malicious"
    )
  )[0];

  assert.equal(first.campaign.status, "delivered");
  assert.equal(first.network.nodes, 4);
  assert.equal(first.network.jobs, 6);
  assert.equal(first.network.rejected_results, 1);
  assert.ok(
    new Set(first.trace.jobs.map((job) => job.assigned_node_id)).size >= 3
  );
  assert.equal(first.trace.graph_nodes.length, 5);
  assert.equal(first.trace.verifications.filter((row) => row.passed).length, 5);
  assert.equal(first.trace.verifications.filter((row) => !row.passed).length, 1);
  assert.equal(first.rewards.events.length, 5);
  assert.equal(first.rewards.stages.points.status, "active");
  assert.equal(first.rewards.stages.testnet.status, "preview");
  assert.equal(
    first.rewards.stages.testnet.transactions.length,
    first.rewards.events.length
  );
  assert.equal(first.rewards.stages.real_token.status, "blocked");
  assert.throws(
    () => platform.rewardStages.broadcastRealToken(),
    /blocked/
  );
  assert.equal(
    first.rewards.accounts.some((row) => row.node_id === malicious.id),
    false
  );
  assert.ok(
    first.rewards.events.reduce(
      (sum, event) => sum + Number(event.amount),
      0
    ) <= first.campaign.budget_points
  );

  const second = await platform.runDemo();
  assert.equal(second.rewards.events.length, first.rewards.events.length);
  assert.deepEqual(
    second.rewards.accounts.map((row) => [row.id, row.balance]).sort(),
    first.rewards.accounts.map((row) => [row.id, row.balance]).sort()
  );
  assert.equal(
    (await platform.store.list("satisfaction_decisions")).length,
    1
  );

  const overview = await platform.overview();
  assert.equal(overview.profile.synthetic_only, true);
  assert.equal(overview.metrics.compute_nodes, 4);
  assert.equal(overview.metrics.rejected_results, 1);
  assert.equal(overview.metrics.compiled_quality >= overview.metrics.baseline_quality, true);
  assert.equal(overview.rewards.stages.real_token.status, "blocked");
  assert.ok(overview.activity.length > 0);
});

test("each completed synthetic response creates a traceable campaign", async (t) => {
  const { platform } = await fixture(t);
  const result = await platform.ingestCompletedResponse({
    synthetic: true,
    prompt: "Create a deterministic software delivery dashboard.",
    response:
      "The response defines campaign, verification and reward views. API_KEY=supersecretvalue123456",
    acceptanceCriteria: [
      "Campaign is created",
      "Independent verification is recorded"
    ]
  });

  assert.equal(result.run.status, "completed");
  assert.equal(result.memory_units.length, 3);
  assert.equal(
    result.campaign.campaign.status,
    "awaiting_satisfaction"
  );
  assert.equal(result.campaign.context_pack.id, result.context_pack.id);
  assert.equal(result.campaign.memory_units.length, 3);
  assert.equal(result.campaign.graph_nodes.length, 5);
  assert.equal(result.campaign.reward_events.length, 5);
  assert.equal(
    (await fs.readFile(platform.config.statePath, "utf8")).includes(
      "supersecretvalue123456"
    ),
    false
  );
  await assert.rejects(
    () =>
      platform.ingestCompletedResponse({
        synthetic: false,
        prompt: "real prompt",
        response: "real response"
      }),
    /requires synthetic/
  );
});

test("campaign reward settlement respects its point budget", async (t) => {
  const { platform } = await fixture(t, {
    defaultCampaignBudgetPoints: 100
  });
  const scenario = await platform.generateScenario();
  const context = await platform.compileContext({
    query: scenario.objective,
    acceptanceCriteria: scenario.acceptance_criteria
  });
  const campaign = await platform.createCampaign({
    contextPackId: context.id,
    objective: `${scenario.objective} Low-budget validation.`,
    acceptanceCriteria: scenario.acceptance_criteria,
    budgetPoints: 100
  });
  const status = await platform.runCampaign(campaign.id);
  const rewards = await platform.rewards();
  const total = rewards.events
    .filter((row) => row.campaign_id === campaign.id)
    .reduce((sum, row) => sum + Number(row.amount), 0);

  assert.equal(status.campaign.status, "awaiting_satisfaction");
  assert.equal(status.campaign.spent_points, 100);
  assert.equal(total, 100);
  const elevated = await platform.decideSatisfaction(campaign.id, {
    decision: "elevate",
    reason: "Add one final human criterion.",
    criteria: ["Owner confirms visual quality"]
  });
  assert.equal(elevated.campaign.status, "running");
  assert.ok(
    elevated.campaign.acceptance_criteria.includes(
      "Owner confirms visual quality"
    )
  );
});

test("sandbox migration declares synthetic entities, RLS and immutable ledgers", async () => {
  const migration = await fs.readFile(
    new URL(
      "../supabase/migrations/202606240001_sharedbrain_sandbox.sql",
      import.meta.url
    ),
    "utf8"
  );
  for (const table of [
    "data_sources",
    "data_objects",
    "memory_units",
    "context_packs",
    "improvement_campaigns",
    "satisfaction_decisions",
    "compute_nodes",
    "compute_jobs",
    "job_results",
    "verifications",
    "contributions",
    "reward_events",
    "reward_accounts"
  ]) {
    assert.match(migration, new RegExp(`create table public\\.${table}`));
    assert.match(
      migration,
      new RegExp(`alter table public\\.${table} enable row level security`)
    );
  }
  assert.match(migration, /create trigger data_objects_immutable/);
  assert.match(migration, /create trigger reward_events_immutable/);
  assert.match(migration, /check \(synthetic = true\)/);
});
