#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { loadConfig } from "../../packages/core/src/config.mjs";
import { priceForModel } from "../../packages/core/src/pricing.mjs";
import { createServices } from "../../packages/core/src/services.mjs";

const config = loadConfig();
const services = createServices(config);
const [command = "help", ...args] = process.argv.slice(2);

function option(name, fallback = null) {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : fallback;
}

async function ensureDirectoryTree(projectId) {
  const projectRoot = path.join(config.projectsPath, projectId);
  for (const directory of [
    "overview",
    "architecture",
    "decisions",
    "tasks",
    "knowledge",
    "incidents",
    "artifacts",
    "runs"
  ]) {
    await fs.mkdir(path.join(projectRoot, directory), { recursive: true });
  }
  return projectRoot;
}

async function bootstrap() {
  await services.store.init();
  await ensureDirectoryTree("sharedbrain");
  await fs.mkdir(config.sharedPath, { recursive: true });
  await fs.mkdir(path.join(config.root, ".sharedbrain", "codex"), {
    recursive: true
  });

  const envPath = path.join(config.root, ".env.local");
  try {
    await fs.access(envPath);
  } catch {
    await fs.writeFile(
      envPath,
      [
        "# Local secrets. Never commit this file.",
        "OPENAI_API_KEY=",
        "LITELLM_API_KEY=",
        "SUPABASE_SERVICE_ROLE_KEY=",
        ""
      ].join("\n"),
      "utf8"
    );
  }

  const codexConfigPath = path.join(
    config.root,
    ".sharedbrain",
    "codex",
    "config.toml"
  );
  await fs.writeFile(
    codexConfigPath,
    [
      `model = "${config.defaultModel}"`,
      'model_provider = "sharedbrain"',
      'approval_policy = "never"',
      'sandbox_mode = "workspace-write"',
      "",
      "[model_providers.sharedbrain]",
      'name = "SharedBrain LiteLLM"',
      `base_url = "${config.liteLlmBaseUrl}"`,
      'env_key = "LITELLM_API_KEY"',
      'wire_api = "responses"',
      ""
    ].join("\n"),
    "utf8"
  );

  await services.store.upsert(
    "projects",
    (project) => project.id === "sharedbrain",
    {
      id: "sharedbrain",
      name: "SharedBrain",
      classification: "internal",
      status: "active",
      working_directory: config.root,
      context_directory: path.join(config.projectsPath, "sharedbrain"),
      budget_per_run_usd: 5,
      budget_per_day_usd: 15,
      allowed_providers: ["deepseek", "litellm", "codex"],
      allowed_models: ["brain-fast", "brain-deep", "brain-code"]
    },
    "prj"
  );
  for (const projectId of ["sharedbrain", "voicetree"]) {
    const project = await services.store.get("projects", projectId);
    if (!project) continue;
    await services.store.update("projects", projectId, {
      budget_per_run_usd: 5,
      budget_per_day_usd: 15,
      allowed_providers: ["deepseek", "litellm", "codex"],
      allowed_models: ["brain-fast", "brain-deep", "brain-code"]
    });
    await services.store.upsert(
      "automation_policies",
      (policy) => policy.project_id === projectId,
      {
        project_id: projectId,
        enabled: true,
        allowed_pipelines: ["research", "organize", "delivery"],
        checks:
          projectId === "sharedbrain"
            ? ["node --test", "node --check apps/gateway/server.mjs"]
            : ["pnpm run test:t0:local"],
        check_timeout_ms: 900000,
        auto_merge: true,
        auto_deploy: false,
        graph_enabled: true,
        max_agents: config.graphMaxAgents,
        max_depth: config.graphMaxDepth,
        max_refinement_rounds: config.graphMaxRefinementRounds,
        rollout: "pilot"
      },
      "aut"
    );
  }
  await services.store.upsert(
    "memberships",
    (membership) =>
      membership.user_id === config.localAdmin &&
      membership.project_id === "sharedbrain",
    {
      user_id: config.localAdmin,
      project_id: "sharedbrain",
      role: "owner"
    },
    "mem"
  );
  await services.modelRegistry.ensureDefaults();
  for (const projectId of ["sharedbrain", "voicetree"]) {
    if (await services.store.get("projects", projectId)) {
      await services.coordinators.getOrCreate(projectId);
    }
  }
  await services.git.ensureRepository();
  console.log(`SharedBrain bootstrapped at ${config.root}`);
  console.log(`Secrets file prepared at ${envPath}`);
}

async function addProject() {
  const projectId = option("id");
  const name = option("name", projectId);
  if (!projectId) throw new Error("--id is required");
  const projectRoot = await ensureDirectoryTree(projectId);
  const project = await services.store.create(
    "projects",
    {
      id: projectId,
      name,
      classification: option("classification", "internal"),
      status: "active",
      working_directory: option("code", projectRoot),
      context_directory: projectRoot,
      budget_per_run_usd: Number(option("run-budget", 5)),
      budget_per_day_usd: Number(option("day-budget", 15)),
      allowed_providers: ["deepseek", "litellm", "codex"],
      allowed_models: ["brain-fast", "brain-deep", "brain-code"]
    },
    "prj"
  );
  await services.store.create(
    "memberships",
    {
      user_id: config.localAdmin,
      project_id: projectId,
      role: "owner"
    },
    "mem"
  );
  console.log(JSON.stringify(project, null, 2));
}

async function run() {
  const projectId = option("project", "sharedbrain");
  const prompt = option("prompt");
  const agent = option("agent", "codex");
  if (!prompt) throw new Error("--prompt is required");
  const response = await fetch(
    `http://${config.host}:${config.port}/api/runs`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-sharedbrain-user": config.localAdmin
      },
      body: JSON.stringify({ project_id: projectId, prompt, agent })
    }
  );
  console.log(JSON.stringify(await response.json(), null, 2));
  if (!response.ok) process.exitCode = 1;
}

async function sync() {
  console.log(JSON.stringify(await services.git.commitPending(), null, 2));
}

async function gateway(route, options = {}) {
  const response = await fetch(`http://${config.host}:${config.port}${route}`, {
    ...options,
    headers: {
      "content-type": "application/json",
      "x-sharedbrain-user": config.localAdmin,
      ...(options.headers ?? {})
    }
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? `HTTP ${response.status}`);
  return payload;
}

async function capture() {
  const action = args[0] ?? "status";
  if (action === "status") {
    const [sources, sessions] = await Promise.all([
      gateway("/api/capture/sources"),
      gateway("/api/capture/sessions")
    ]);
    console.log(
      JSON.stringify(
        { sources: sources.sources, sessions: sessions.sessions.slice(0, 20) },
        null,
        2
      )
    );
    return;
  }
  if (action === "backfill") {
    console.log(
      JSON.stringify(
        await gateway("/api/capture/backfill", {
          method: "POST",
          body: JSON.stringify({ source: option("source") })
        }),
        null,
        2
      )
    );
    return;
  }
  if (action === "retry") {
    const sessionId = option("session");
    if (!sessionId) throw new Error("--session is required");
    console.log(
      JSON.stringify(
        await gateway(
          `/api/capture/sessions/${encodeURIComponent(sessionId)}/retry`,
          { method: "POST", body: "{}" }
        ),
        null,
        2
      )
    );
    return;
  }
  if (action === "ingest") {
    const filePath = option("file");
    if (!filePath) throw new Error("--file is required");
    const content = await fs.readFile(path.resolve(filePath), "utf8");
    const ndjson = filePath.toLowerCase().endsWith(".ndjson");
    console.log(
      JSON.stringify(
        await gateway("/api/capture/ingest", {
          method: "POST",
          headers: {
            "content-type": ndjson
              ? "application/x-ndjson"
              : "application/json"
          },
          body: content
        }),
        null,
        2
      )
    );
    return;
  }
  throw new Error(`Unknown capture action: ${action}`);
}

async function graph() {
  const action = args[0] ?? "status";
  const projectId = option("project", "sharedbrain");
  if (action === "backlog") {
    console.log(
      JSON.stringify(await services.graph.enqueueBacklog(projectId), null, 2)
    );
    return;
  }
  const workflowId = option("workflow");
  if (!workflowId) throw new Error("--workflow is required");
  if (action === "status") {
    console.log(
      JSON.stringify(await services.graph.status(workflowId), null, 2)
    );
    return;
  }
  if (action === "plan" || action === "execute") {
    console.log(
      JSON.stringify(await services.graph.plan(workflowId), null, 2)
    );
    return;
  }
  throw new Error(`Unknown graph action: ${action}`);
}

async function doctor() {
  const checks = [];
  async function check(name, operation) {
    try {
      const detail = await operation();
      checks.push({ name, ok: true, detail });
    } catch (error) {
      checks.push({ name, ok: false, detail: error.message });
    }
  }
  await check("workspace", async () => {
    await fs.access(config.root);
    return config.root;
  });
  await check("state", async () => {
    await services.store.init();
    return config.statePath;
  });
  await check("project", async () => {
    const project = await services.store.get("projects", "sharedbrain");
    if (!project) throw new Error("Pilot project missing");
    return project.id;
  });
  await check("git", async () => {
    await services.git.ensureRepository();
    return "repository ready";
  });
  await check("gateway", async () => {
    const response = await fetch(`http://${config.host}:${config.port}/health`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return "online";
  });
  await check("DeepSeek automation", async () => {
    const credentials = await services.credentials.list();
    if (
      process.env.DEEPSEEK_API_KEY ||
      credentials.some(
        (row) => row.provider === "deepseek" && row.configured === true
      )
    ) {
      return "credential configured";
    }
    throw new Error("not configured; add it in the Providers panel");
  });
  await check("Autonomous code routing", async () => {
    if (!config.liteLlmApiKey) {
      throw new Error("LITELLM_API_KEY is not configured");
    }
    if (!process.env.OPENAI_API_KEY) {
      throw new Error("OPENAI_API_KEY is not configured");
    }
    const health = await services.models.liteLlmHealth();
    if (!health.online) {
      throw new Error("LiteLLM proxy is offline");
    }
    if (!priceForModel("brain-code")) {
      throw new Error("brain-code conservative prices are not configured");
    }
    return "LiteLLM and measured brain-code pricing configured";
  });
  await check("UniBrain bridge", async () => {
    const health = await services.voicetree.health();
    if (!health.online) throw new Error(health.error ?? "offline");
    return health.url;
  });
  await check("Manual Codex session", async () => {
    if (process.env.OPENAI_API_KEY) {
      return "OpenAI API credential configured";
    }
    const home = process.env.USERPROFILE ?? process.env.HOME;
    if (home) {
      await fs.access(path.join(home, ".codex", "auth.json"));
      return "local Codex ChatGPT session configured";
    }
    throw new Error("not configured; deterministic previews remain available");
  });
  for (const item of checks) {
    console.log(`${item.ok ? "OK" : "WARN"} ${item.name}: ${item.detail}`);
  }
  const optional = new Set([
    "gateway",
    "DeepSeek automation",
    "Autonomous code routing",
    "UniBrain bridge",
    "Manual Codex session"
  ]);
  if (checks.some((item) => !item.ok && !optional.has(item.name))) {
    process.exitCode = 1;
  }
}

function help() {
  console.log(`brain commands:
  bootstrap
  doctor
  project-add --id <slug> --name <name> [--code <path>]
  run --project <id> --agent codex|system --prompt <text>
  capture status
  capture backfill [--source codex|claude-code|opencode]
  capture retry --session <capture-session-id>
  capture ingest --file <capture.json|capture.ndjson>
  graph backlog --project <id>
  graph status --workflow <workflow-id>
  graph plan --workflow <workflow-id>
  sync`);
}

try {
  if (command === "bootstrap") await bootstrap();
  else if (command === "doctor") await doctor();
  else if (command === "project-add") await addProject();
  else if (command === "run") await run();
  else if (command === "capture") await capture();
  else if (command === "graph") await graph();
  else if (command === "sync") await sync();
  else help();
} catch (error) {
  console.error(error.stack ?? error.message);
  process.exitCode = 1;
}
