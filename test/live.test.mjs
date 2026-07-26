import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loadLiveConfig } from "../packages/core/src/live-config.mjs";
import { LivePlatform } from "../packages/core/src/live-platform.mjs";

async function fixture(t, dependencies = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sharedbrain-live-"));
  const runtime = path.join(root, "runtime");
  const workspace = path.join(root, "authorized-workspace");
  await fs.mkdir(runtime, { recursive: true });
  await fs.mkdir(workspace, { recursive: true });
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const config = loadLiveConfig({
    root: runtime,
    liveRoot: path.join(runtime, ".sharedbrain-live"),
    workspaceRoot: workspace,
    port: 18991,
    networkPort: 18992,
    pairingTtlMs: 60000
  });
  const platform = new LivePlatform(config, {
    ...dependencies,
    machine:
      dependencies.machine ??
      (() => ({
        hostname: "TEST-PC",
        platform: "win32",
        release: "11",
        architecture: "x64",
        cpu_cores: 8,
        cpu_model: "Test CPU",
        ram_gb: 16
      }))
  });
  return { root, runtime, workspace, config, platform };
}

function fakeCredentials() {
  const secrets = new Map();
  return {
    set: async (provider, secret) => {
      secrets.set(provider, String(secret));
      return {
        provider,
        storage: "test-dpapi",
        configured: true,
        last_four: String(secret).slice(-4)
      };
    },
    get: async (provider) => {
      if (!secrets.has(provider)) throw new Error(`missing credential: ${provider}`);
      return secrets.get(provider);
    },
    list: async () => [...secrets.keys()].map((provider) => ({ provider, configured: true })),
    remove: async (provider) => {
      secrets.delete(provider);
      return { provider, configured: false };
    }
  };
}

test("live activation requires explicit consent and fixed workspace scope", async (t) => {
  const { root, workspace, config, platform } = await fixture(t);
  await platform.init();
  await assert.rejects(() => platform.activate({ accepted: false }), /explicit consent/);
  await assert.rejects(
    () => platform.activate({ accepted: true, workspace_root: root }),
    /activation scope/
  );
  const result = await platform.activate({
    accepted: true,
    workspace_root: workspace,
    scopes: { workspace_text: true }
  });
  assert.equal(result.profile.active, true);
  assert.equal(result.node.name, "TEST-PC");
  assert.equal(result.node.synthetic, undefined);
  assert.equal(config.syntheticOnly, false);
});

test("live sync indexes authorized files while excluding and redacting secrets", async (t) => {
  const { workspace, config, platform } = await fixture(t);
  await fs.writeFile(
    path.join(workspace, "README.md"),
    "# Real Project\n\nAPI_KEY=supersecretvalue123456\n## Architecture\n",
    "utf8"
  );
  await fs.writeFile(
    path.join(workspace, "package.json"),
    JSON.stringify({
      name: "real-project",
      scripts: { test: "node --test" },
      dependencies: { example: "1.0.0" }
    }),
    "utf8"
  );
  await fs.writeFile(path.join(workspace, ".env.local"), "TOKEN=must-not-read", "utf8");
  await fs.mkdir(path.join(workspace, "node_modules"), { recursive: true });
  await fs.writeFile(path.join(workspace, "node_modules", "hidden.js"), "secret", "utf8");

  await platform.init();
  const activated = await platform.activate({ accepted: true });
  assert.equal(activated.sync.snapshot.file_count, 2);
  assert.equal(activated.sync.context_pack.synthetic, false);
  assert.ok(activated.sync.context_pack.token_savings >= 0);
  const state = await fs.readFile(config.statePath, "utf8");
  assert.doesNotMatch(state, /supersecretvalue123456|must-not-read/);
  assert.doesNotMatch(state, /hidden\.js/);

  const second = await platform.syncWorkspace();
  assert.equal(second.unchanged, true);
  const overview = await platform.overview();
  assert.equal(overview.profile.active, true);
  assert.equal(overview.profile.synthetic_only, false);
  assert.equal(overview.production.product_mode, "production-desktop");
  assert.equal(overview.cloud.status, "connected");
  assert.equal(overview.metrics.compute_nodes, 1);
  assert.equal(overview.metrics.jobs, 1);
  assert.equal(overview.metrics.accepted_results, 1);
  assert.equal(overview.metrics.workspace_files, 2);
  assert.ok(overview.memory_units.length >= 3);
  const production = await platform.productionStatus();
  assert.equal(production.economic_mode, "production-ledger-locked");
  const unibrain = await platform.uniBrainSnapshot();
  assert.equal(unibrain.project_id, "sharedbrain");
  assert.equal(unibrain.layout, "neural-force");
});

test("workspace IDE lists reads searches proposes and applies approved diffs safely", async (t) => {
  const { workspace, config, platform } = await fixture(t);
  const readme = path.join(workspace, "README.md");
  await fs.writeFile(
    readme,
    "# Workspace IDE\n\nSharedBrain deve editar por proposta auditavel.\n",
    "utf8"
  );
  await fs.writeFile(path.join(workspace, ".env.local"), "TOKEN=must-not-read", "utf8");
  await platform.init();
  await platform.activate({ accepted: true });

  const files = await platform.workspaceFiles();
  assert.ok(files.files.some((file) => file.path === "README.md"));
  assert.ok(files.files.every((file) => !file.path.includes(".env")));

  const file = await platform.workspaceFileRead({ path: "README.md" });
  assert.equal(file.can_edit, true);
  assert.match(file.content, /Workspace IDE/);

  const search = await platform.workspaceSearch({ query: "proposta" });
  assert.equal(search.count, 1);
  assert.equal(search.results[0].path, "README.md");

  const proposedContent = `${file.content}\n## IDE\n\nPatch aprovado pelo usuario.\n`;
  const proposal = await platform.workspaceDiffPreview({
    path: "README.md",
    proposed_content: proposedContent,
    reason: "Teste de patch auditavel"
  });
  assert.equal(proposal.can_apply, true);
  assert.match(proposal.diff, /Patch aprovado pelo usuario/);

  const applied = await platform.workspacePatchApply({
    proposal_id: proposal.id,
    approved: true
  });
  assert.equal(applied.status, "applied");
  assert.match(await fs.readFile(readme, "utf8"), /Patch aprovado pelo usuario/);

  await assert.rejects(
    () => platform.workspaceFileRead({ path: ".env.local" }),
    /excluded/
  );
  await assert.rejects(
    () => platform.workspaceFileRead({ path: path.join(os.tmpdir(), "outside.txt") }),
    /relative|outside/
  );
  await assert.rejects(
    () =>
      platform.workspaceDiffPreview({
        path: "README.md",
        proposed_content: `${proposedContent}\nOPENAI_API_KEY=sk-test-secret-value\n`,
        reason: "segredo"
      }),
    /secret-like content/
  );
  const state = await fs.readFile(config.statePath, "utf8");
  assert.doesNotMatch(state, /must-not-read|sk-test-secret-value/);
});

test("pairing codes are one-time and node heartbeats require the returned token", async (t) => {
  const { platform } = await fixture(t);
  await platform.init();
  await platform.activate({ accepted: true });
  await platform.setNetworkEnabled(true);
  const pairing = await platform.createPairingCode();
  assert.match(pairing.code, /^\d{6}$/);
  assert.ok(pairing.coordinator_urls.length >= 1);
  assert.ok(pairing.coordinator_urls.every((url) => url.endsWith(":18992")));

  const enrollment = await platform.enrollNode({
    pairing_code: pairing.code,
    fingerprint: "second-machine",
    name: "Notebook da equipe",
    cpu_cores: 4,
    ram_gb: 8,
    platform: "win32",
    architecture: "x64"
  });
  assert.equal(enrollment.node.kind, "worker");
  assert.ok(enrollment.node_token.length > 30);
  const claimed = await platform.claimJobs(
    enrollment.node.id,
    enrollment.node_token
  );
  assert.equal(claimed.length, 1);
  assert.equal(claimed[0].stage, "capability_probe");
  const duplicateClaim = await platform.claimJobs(
    enrollment.node.id,
    enrollment.node_token
  );
  assert.equal(duplicateClaim.length, 1);
  const claimedCheckpoints = await platform.listJobCheckpoints({
    job_id: claimed[0].id
  });
  assert.equal(claimedCheckpoints.checkpoints.length, 1);
  assert.equal(claimedCheckpoints.checkpoints[0].status, "claimed");
  const result = await platform.submitJobResult(
    enrollment.node.id,
    enrollment.node_token,
    claimed[0].id,
    {
      output: {
        cpu_cores: 4,
        ram_gb: 8,
        platform: "win32",
        architecture: "x64"
      }
    }
  );
  assert.equal(result.status, "accepted");
  const finishedCheckpoints = await platform.listJobCheckpoints({
    job_id: claimed[0].id
  });
  assert.equal(finishedCheckpoints.checkpoints.length, 2);
  assert.ok(finishedCheckpoints.checkpoints.some((row) => row.status === "verified"));
  const inventoryJobs = await platform.claimJobs(
    enrollment.node.id,
    enrollment.node_token
  );
  assert.equal(inventoryJobs.length, 1);
  assert.equal(inventoryJobs[0].stage, "workspace_inventory");
  const inventoryResult = await platform.submitJobResult(
    enrollment.node.id,
    enrollment.node_token,
    inventoryJobs[0].id,
    {
      output: {
        file_count: 12,
        digest: "a".repeat(64)
      }
    }
  );
  assert.equal(inventoryResult.status, "accepted");
  await assert.rejects(
    () => platform.enrollNode({ pairing_code: pairing.code }),
    /invalid or expired/
  );
  await assert.rejects(
    () => platform.heartbeat(enrollment.node.id, "wrong-token"),
    /authentication failed/
  );
  const heartbeat = await platform.heartbeat(
    enrollment.node.id,
    enrollment.node_token,
    { load: 0.25 }
  );
  assert.equal(heartbeat.ok, true);
  assert.equal(heartbeat.node.load, 0.25);
  const overview = await platform.overview();
  assert.equal(overview.metrics.compute_nodes, 2);
  assert.equal(overview.metrics.online_nodes, 2);
  assert.equal(overview.metrics.accepted_results, 3);
  assert.ok(overview.metrics.job_checkpoints >= 4);
  assert.ok(overview.job_checkpoints.length >= 4);
  assert.ok(overview.trace.nodes.some((node) => node.kind === "checkpoint"));
});

test("live resource policy persists user compute limits", async (t) => {
  const { platform } = await fixture(t);
  await platform.init();
  await platform.activate({ accepted: true });
  const before = await platform.overview();
  const node = before.compute_nodes[0];
  const updated = await platform.setResourcePolicy(node.id, {
    approved: true,
    mode: "silent",
    processing_enabled: true,
    max_cpu_cores: 2,
    max_gpu_units: 0,
    max_ram_gb: 4,
    maximum_temperature_c: 70,
    minimum_battery_percent: 55
  });
  assert.equal(updated.resource_mode, "silent");
  assert.equal(updated.max_cpu_cores, 2);
  assert.equal(updated.max_gpu_units, 0);
  assert.equal(updated.max_ram_gb, 4);
  const after = await platform.overview();
  assert.equal(after.compute_nodes[0].max_cpu_cores, 2);
  assert.equal(after.compute_nodes[0].max_gpu_units, 0);
  assert.equal(after.compute_nodes[0].max_ram_gb, 4);
  assert.equal(after.resource_policies[0].maximum_temperature_c, 70);
  assert.equal(after.resource_policies[0].minimum_battery_percent, 55);
});

test("trace import turns visible chat export into SharedBrain tree", async (t) => {
  const { platform } = await fixture(t);
  await platform.init();
  await platform.activate({ accepted: true });
  const imported = await platform.importTrace({
    authorized: true,
    approved: true,
    synthetic: true,
    source: "qwen-export",
    source_name: "Qwen export autorizado",
    content: JSON.stringify([
      {
        id: "conversation-1",
        title: "Criar app SharedBrain",
        messages: [
          { id: "m1", role: "user", content: "Crie um app com árvore viva." },
          {
            id: "m2",
            role: "assistant",
            content: "Vou gerar ContextPack, bloco de tarefa e verificadores."
          }
        ]
      }
    ])
  });
  assert.equal(imported.sessions.length, 1);
  assert.equal(imported.turns, 2);
  assert.equal(imported.data_objects, 1);
  assert.ok(imported.memory_units >= 3);

  const trace = await platform.traceOverview();
  assert.equal(trace.project_id, "sharedbrain");
  assert.equal(trace.engine.sharedbrain_only, true);
  assert.ok(trace.nodes.some((node) => node.kind === "capture_session"));
  assert.ok(trace.nodes.some((node) => node.kind === "request"));
  assert.ok(trace.nodes.some((node) => node.kind === "task"));
  assert.ok(trace.nodes.some((node) => node.kind === "data_object"));
  assert.ok(trace.nodes.every((node) => node.project_id === "sharedbrain"));
  assert.ok(trace.edges.some((edge) => edge.kind === "capture"));
});

test("authorized source import synthesizes files into auditable memory", async (t) => {
  const { workspace, platform } = await fixture(t);
  await platform.init();
  await platform.activate({ accepted: true });
  const briefPath = path.join(workspace, "brief.md");
  await fs.writeFile(
    briefPath,
    [
      "# Brief Comercial",
      "",
      "## Objetivo",
      "",
      "SharedBrain deve anexar fontes autorizadas ao chat.",
      "OPENAI_API_KEY=sk-test-should-not-persist"
    ].join("\n"),
    "utf8"
  );

  const imported = await platform.importAuthorizedSource({
    authorized: true,
    approved: true,
    source_name: "Brief comercial autorizado",
    file_path: briefPath
  });

  assert.equal(imported.data_objects, 1);
  assert.equal(imported.extraction_status, "text-extracted");
  assert.equal(imported.media_type, "text/markdown");
  assert.ok(imported.extracted_text_chars > 0);
  assert.ok(imported.memory_units >= 4);
  assert.match(imported.data_object.content, /SUMMARY:/);
  assert.doesNotMatch(imported.data_object.content, /sk-test-should-not-persist/);

  const again = await platform.importAuthorizedSource({
    authorized: true,
    approved: true,
    source_name: "Brief comercial autorizado",
    file_path: briefPath
  });
  assert.equal(again.data_object.id, imported.data_object.id);
  const dataObjects = await platform.store.list(
    "data_objects",
    (row) => row.original_content_hash === imported.original_content_hash
  );
  assert.equal(dataObjects.length, 1);

  const secretPath = path.join(workspace, ".env.local");
  await fs.writeFile(secretPath, "TOKEN=must-not-read", "utf8");
  await assert.rejects(
    () =>
      platform.importAuthorizedSource({
        authorized: true,
        approved: true,
        source_name: "Segredo",
        file_path: secretPath
      }),
    /secret-like filenames/
  );

  const imagePath = path.join(workspace, "reference.png");
  await fs.writeFile(imagePath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]));
  const image = await platform.importAuthorizedSource({
    authorized: true,
    approved: true,
    source_name: "Referência visual",
    file_path: imagePath
  });
  assert.equal(image.extraction_status, "metadata-only");
  assert.equal(image.media_type, "image/png");
  assert.match(image.data_object.content, /Hash SHA-256/);
});

test("local model catalog recommends a light model without requiring network", async (t) => {
  const { platform } = await fixture(t, {
    machine: () => ({
      hostname: "LIGHT-PC",
      platform: "win32",
      release: "11",
      architecture: "x64",
      cpu_cores: 10,
      cpu_model: "Intel i5-1235U",
      ram_gb: 8,
      free_ram_gb: 5,
      gpu_units: 1,
      gpu_vram_gb: 0,
      gpu_label: "Intel Iris Xe"
    })
  });
  await platform.init();

  const catalog = await platform.localModelCatalog();

  assert.equal(catalog.project_id, "sharedbrain");
  assert.equal(catalog.recommended.id, "qwen3-4b");
  assert.ok(catalog.runtimes.some((runtime) => runtime.id === "ollama"));
  assert.ok(catalog.models.some((model) => model.id === "gemma3-1b"));
  assert.equal(
    catalog.models.find((model) => model.id === "mistral-small32-24b").can_install,
    false
  );
  const vl = catalog.models.find((model) => model.id === "qwen3-vl-8b");
  assert.equal(vl.can_install, false);
  assert.match(vl.fit_reasons.join(" "), /24 GB RAM|multimodal/);
  assert.match(catalog.recommended.mining_label, /recomendado neste n/);
});

test("local model install with deterministic runner configures Chat without secrets", async (t) => {
  const { config, platform } = await fixture(t, {
    machine: () => ({
      hostname: "LIGHT-PC",
      platform: "win32",
      release: "11",
      architecture: "x64",
      cpu_cores: 10,
      cpu_model: "Intel i5-1235U",
      ram_gb: 8,
      free_ram_gb: 5,
      gpu_units: 0,
      gpu_vram_gb: 0
    })
  });
  await platform.init();

  const result = await platform.installLocalModel({
    approved: true,
    model_id: "gemma3-1b",
    skip_download: true,
    skip_start: true
  });

  assert.equal(result.status, "installed");
  assert.equal(result.chat.provider, "local-model");
  assert.equal(result.chat.model, "gemma3:1b");
  assert.equal(result.chat.connected, true);
  assert.equal(result.chat.secret_persisted, false);
  const state = await fs.readFile(config.statePath, "utf8");
  assert.match(state, /gemma3:1b/);
  assert.doesNotMatch(state, /sk-|hf_|OPENAI_API_KEY=/);
});

test("local model chat uses Ollama-compatible loopback endpoint", async (t) => {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    requests.push({
      method: req.method,
      url: req.url,
      body: JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")
    });
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      model: "qwen3:4b",
      created_at: "2026-07-03T00:00:00.000Z",
      message: { role: "assistant", content: "Resposta local via Ollama fake." },
      prompt_eval_count: 11,
      eval_count: 7
    }));
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const { workspace, platform } = await fixture(t);
  await fs.writeFile(
    path.join(workspace, "README.md"),
    "# Local Chat\n\nSharedBrain deve usar modelo local.\n",
    "utf8"
  );
  await platform.init();
  await platform.activate({ accepted: true });
  const endpoint = `http://127.0.0.1:${server.address().port}`;
  await platform.configureChat({
    provider: "local-model",
    runtime: "ollama",
    model_id: "qwen3-4b",
    model: "qwen3:4b",
    endpoint,
    context_tokens: 4096
  });

  const result = await platform.chatTurn({
    project_id: "sharedbrain",
    authorized: true,
    message: "Responda usando o modelo local."
  });

  assert.match(result.assistant_message.content, /Ollama fake/);
  assert.equal(result.run.provider, "local-model");
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "/api/chat");
  assert.equal(requests[0].body.model, "qwen3:4b");
  assert.equal(requests[0].body.options.num_ctx, 4096);
});

test("local model chat translates llama.cpp memory allocation failures", async (t) => {
  const server = http.createServer(async (_req, res) => {
    res.writeHead(500, { "content-type": "text/plain" });
    res.end(
      "llama-server startup failed after projector CPU offload retry: " +
        "ggml_backend_cpu_buffer_type_alloc_buffer: failed to allocate buffer of size 13165314048 " +
        "alloc_tensor_range: failed to allocate CPU_REPACK buffer of size 13165314048 " +
        "error loading model: unable to allocate CPU_REPACK buffer"
    );
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const { workspace, platform } = await fixture(t);
  await fs.writeFile(
    path.join(workspace, "README.md"),
    "# Llama.cpp Memory\n\nSharedBrain deve traduzir erro de memoria local.\n",
    "utf8"
  );
  await platform.init();
  await platform.activate({ accepted: true });
  await platform.configureChat({
    provider: "local-model",
    runtime: "llama.cpp",
    model_id: "qwen3-vl-8b",
    model: "qwen3-vl-8b-gguf",
    endpoint: `http://127.0.0.1:${server.address().port}`,
    context_tokens: 4096
  });

  await assert.rejects(
    () =>
      platform.chatTurn({
        project_id: "sharedbrain",
        authorized: true,
        message: "Teste memoria."
      }),
    /nao coube na RAM.*12\.3 GB|12\.3 GB.*nao coube na RAM/
  );
});

test("local model install fails clearly when node resources are insufficient", async (t) => {
  const { platform } = await fixture(t, {
    machine: () => ({
      hostname: "TINY-PC",
      platform: "win32",
      release: "11",
      architecture: "x64",
      cpu_cores: 4,
      cpu_model: "Tiny CPU",
      ram_gb: 4,
      free_ram_gb: 2,
      gpu_units: 0,
      gpu_vram_gb: 0
    })
  });
  await platform.init();

  await assert.rejects(
    () =>
      platform.installLocalModel({
        approved: true,
        model_id: "mistral-small32-24b",
        skip_download: true
      }),
    /exige pelo menos 32 GB RAM/
  );
});

test("cloud model catalog exposes MOE providers and BYOK metadata without secrets", async (t) => {
  const credentials = fakeCredentials();
  const { config, platform } = await fixture(t, { credentials });
  await platform.init();

  const catalog = await platform.cloudModelsCatalog();
  assert.ok(catalog.providers.some((provider) => provider.id === "qwen"));
  assert.ok(catalog.providers.some((provider) => provider.id === "zai-glm"));
  assert.ok(catalog.providers.some((provider) => provider.id === "deepseek"));
  assert.ok(catalog.providers.some((provider) => provider.id === "openai-compatible-custom"));

  await platform.configureCloudModel({
    approved: true,
    provider: "deepseek",
    api_key: "sk-test-super-secret-cloud-key",
    base_url: "http://127.0.0.1:19000",
    model: "deepseek-v4-flash",
    activate_moe: true
  });
  const state = await fs.readFile(config.statePath, "utf8");
  assert.doesNotMatch(state, /sk-test-super-secret-cloud-key/);
  assert.match(state, /provider_credentials:deepseek/);
  const status = await platform.chatStatus();
  assert.equal(status.provider, "moe-router");
  assert.equal(status.connected, true);
});

test("moe route preview chooses GLM DeepSeek and Qwen by intent", async (t) => {
  const credentials = fakeCredentials();
  const { platform } = await fixture(t, { credentials });
  await platform.init();
  for (const provider of ["qwen", "zai-glm", "deepseek"]) {
    await platform.configureCloudModel({
      approved: true,
      provider,
      api_key: `sk-test-${provider}-secret`,
      base_url: `http://127.0.0.1/${provider}`,
      model: provider === "zai-glm" ? "glm-5.2" : provider === "deepseek" ? "deepseek-v4-pro" : "qwen3.6-flash"
    });
  }

  const repoWide = await platform.moeRoutePreview({
    message: "Refatore o workspace inteiro, entenda o repo e proponha um patch cross-file."
  });
  assert.equal(repoWide.route_plan.route_type, "repo_wide_ide");
  assert.equal(repoWide.route_plan.provider, "zai-glm");

  const critical = await platform.moeRoutePreview({
    message: "Faça uma revisão crítica com raciocínio e valide riscos de performance."
  });
  assert.equal(critical.route_plan.route_type, "critical_reasoning");
  assert.equal(critical.route_plan.provider, "deepseek");

  const general = await platform.moeRoutePreview({
    message: "Escreva uma resposta comercial curta para o usuário."
  });
  assert.equal(general.route_plan.route_type, "general_chat");
  assert.equal(general.route_plan.provider, "qwen");
});

test("moe chat exports repo context redacted and records invocation receipts", async (t) => {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    requests.push({ url: req.url, authorization: req.headers.authorization, body });
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      id: "glm-response-1",
      choices: [
        {
          message: {
            role: "assistant",
            content: JSON.stringify({
              answer: "Resposta MOE com contexto repo redigido.",
              context_used: ["RepoContextPack", "README.md"],
              evidence: ["Contexto exportado pelo SharedBrain."],
              next_actions: ["Revisar diff proposto"],
              campaign_seed: {
                objective: "Refinar tarefa IDE",
                specialists: ["architecture", "qa"],
                checkpoints: ["baseline", "review"]
              },
              risk_flags: []
            })
          }
        }
      ],
      usage: { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 }
    }));
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => server.close());

  const credentials = fakeCredentials();
  const { workspace, config, platform } = await fixture(t, { credentials });
  await fs.writeFile(
    path.join(workspace, "README.md"),
    "# Repo Context\n\nSharedBrain IDE deve usar contexto amplo.\n",
    "utf8"
  );
  await fs.mkdir(path.join(workspace, "src"), { recursive: true });
  await fs.writeFile(path.join(workspace, "src", "app.js"), "export const value = 'repo';\n", "utf8");
  await fs.writeFile(path.join(workspace, ".env.local"), "TOKEN=must-not-read", "utf8");
  await platform.init();
  await platform.activate({ accepted: true });
  await platform.configureCloudModel({
    approved: true,
    provider: "zai-glm",
    api_key: "sk-test-glm-secret",
    base_url: `http://127.0.0.1:${server.address().port}`,
    model: "glm-5.2",
    activate_moe: true
  });

  const result = await platform.chatTurn({
    project_id: "sharedbrain",
    authorized: true,
    message: "Como IDE, analise o repo inteiro e proponha próximos passos."
  });
  assert.equal(result.route_plan.provider, "zai-glm");
  assert.equal(result.context_export.mode, "repo-wide-redacted");
  assert.ok(result.context_export.file_count >= 1);
  assert.equal(result.provider_usage.provider, "zai-glm");
  assert.match(requests[0].body.messages[0].content, /REPO_CONTEXT_EXPORT_ID/);
  assert.match(requests[0].body.messages[0].content, /README\.md/);
  assert.doesNotMatch(requests[0].body.messages[0].content, /must-not-read/);
  const state = await fs.readFile(config.statePath, "utf8");
  assert.doesNotMatch(state, /sk-test-glm-secret|must-not-read/);
  const invocations = await platform.moeInvocationHistory();
  assert.equal(invocations.invocations[0].status, "accepted");
  const exports = await platform.store.list("context_exports");
  assert.equal(exports[0].content_persisted, false);
  assert.equal(exports[0].file_count, result.context_export.file_count);
});

test("moe tools can read/search workspace and block mutation tools", async (t) => {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    requests.push(body);
    const hasToolResult = body.messages?.some?.((message) => message.role === "tool");
    const prompt = body.messages?.[0]?.content ?? "";
    res.writeHead(200, { "content-type": "application/json" });
    if (!hasToolResult && /bloqueie patch/i.test(prompt)) {
      return res.end(JSON.stringify({
        id: "tool-block-1",
        choices: [
          {
            message: {
              role: "assistant",
              content: "",
              tool_calls: [
                {
                  id: "call_block",
                  type: "function",
                  function: {
                    name: "workspace_patch_apply",
                    arguments: JSON.stringify({ proposal_id: "patch_fake" })
                  }
                }
              ]
            }
          }
        ],
        usage: { prompt_tokens: 4, completion_tokens: 1 }
      }));
    }
    if (!hasToolResult) {
      return res.end(JSON.stringify({
        id: "tool-search-1",
        choices: [
          {
            message: {
              role: "assistant",
              content: "",
              tool_calls: [
                {
                  id: "call_search",
                  type: "function",
                  function: {
                    name: "workspace_search",
                    arguments: JSON.stringify({ query: "ToolCall" })
                  }
                }
              ]
            }
          }
        ],
        usage: { prompt_tokens: 4, completion_tokens: 1 }
      }));
    }
    const toolContent = body.messages.find((message) => message.role === "tool")?.content ?? "";
    return res.end(JSON.stringify({
      id: "tool-final",
      choices: [
        {
          message: {
            role: "assistant",
            content: JSON.stringify({
              answer: /requires_human_approval/.test(toolContent)
                ? "Patch bloqueado corretamente."
                : "Busca executada corretamente.",
              context_used: ["workspace tool"],
              evidence: [toolContent.slice(0, 120)],
              next_actions: [],
              campaign_seed: { objective: "Validar tools MOE", specialists: ["qa"], checkpoints: ["tool"] },
              risk_flags: []
            })
          }
        }
      ],
      usage: { prompt_tokens: 6, completion_tokens: 3 }
    }));
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => server.close());

  const credentials = fakeCredentials();
  const { workspace, platform } = await fixture(t, { credentials });
  const readme = path.join(workspace, "README.md");
  await fs.writeFile(readme, "# Tools\n\nToolCall aparece aqui.\n", "utf8");
  await platform.init();
  await platform.activate({ accepted: true });
  await platform.configureCloudModel({
    approved: true,
    provider: "qwen",
    api_key: "sk-test-qwen-secret",
    base_url: `http://127.0.0.1:${server.address().port}`,
    model: "qwen3.6-flash",
    activate_moe: true
  });

  const searchResult = await platform.chatTurn({
    project_id: "sharedbrain",
    authorized: true,
    message: "Busque ToolCall no workspace."
  });
  assert.equal(searchResult.expert_runs[0].specialist, "workspace_search");
  assert.equal(searchResult.expert_runs[0].status, "ok");
  assert.ok(requests.some((body) =>
    body.messages?.some?.((message) => message.role === "tool" && /README\.md/.test(message.content))
  ));

  const before = await fs.readFile(readme, "utf8");
  const blockedResult = await platform.chatTurn({
    project_id: "sharedbrain",
    authorized: true,
    message: "Bloqueie patch apply e confirme aprovação humana."
  });
  assert.equal(blockedResult.expert_runs[0].specialist, "workspace_patch_apply");
  assert.equal(blockedResult.expert_runs[0].status, "blocked");
  assert.equal(await fs.readFile(readme, "utf8"), before);
});

test("moe router falls back when primary cloud provider fails", async (t) => {
  const glmServer = http.createServer(async (_req, res) => {
    res.writeHead(429, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { message: "rate limit" } }));
  });
  const qwenServer = http.createServer(async (_req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      id: "qwen-fallback",
      choices: [
        {
          message: {
            role: "assistant",
            content: JSON.stringify({
              answer: "Fallback Qwen aceito.",
              context_used: ["fallback"],
              evidence: ["GLM falhou e Qwen respondeu."],
              next_actions: [],
              campaign_seed: { objective: "Validar fallback", specialists: ["qa"], checkpoints: ["fallback"] },
              risk_flags: []
            })
          }
        }
      ],
      usage: { prompt_tokens: 5, completion_tokens: 3 }
    }));
  });
  await new Promise((resolve, reject) => {
    glmServer.once("error", reject);
    glmServer.listen(0, "127.0.0.1", resolve);
  });
  await new Promise((resolve, reject) => {
    qwenServer.once("error", reject);
    qwenServer.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => {
    glmServer.close();
    qwenServer.close();
  });

  const credentials = fakeCredentials();
  const { workspace, platform } = await fixture(t, { credentials });
  await fs.writeFile(path.join(workspace, "README.md"), "# Fallback\n\nRepo amplo.\n", "utf8");
  await platform.init();
  await platform.activate({ accepted: true });
  await platform.configureCloudModel({
    approved: true,
    provider: "zai-glm",
    api_key: "sk-test-glm",
    base_url: `http://127.0.0.1:${glmServer.address().port}`,
    model: "glm-5.2",
    activate_moe: true
  });
  await platform.configureCloudModel({
    approved: true,
    provider: "qwen",
    api_key: "sk-test-qwen",
    base_url: `http://127.0.0.1:${qwenServer.address().port}`,
    model: "qwen3.6-flash"
  });

  const result = await platform.chatTurn({
    project_id: "sharedbrain",
    authorized: true,
    message: "Analise o repo inteiro como IDE."
  });
  assert.equal(result.route_plan.provider, "qwen");
  assert.equal(result.route_plan.fallback_from, "zai-glm");
  const invocations = await platform.moeInvocationHistory();
  assert.ok(invocations.invocations.some((row) => row.provider === "zai-glm" && row.status === "error"));
  assert.ok(invocations.invocations.some((row) => row.provider === "qwen" && row.status === "accepted"));
});

test("chat turn prepares context, persists visible messages and creates a campaign", async (t) => {
  let observedPrompt = "";
  const { workspace, platform } = await fixture(t, {
    chatRunner: {
      complete: async ({ prompt, contextPack, sessionId }) => {
        observedPrompt = prompt;
        assert.equal(contextPack.project_id, "sharedbrain");
        assert.match(sessionId, /^chat_/);
        return {
          content: "Resposta do Codex fake usando o ContextPack autorizado.",
          model: "fake-codex",
          thread_id: "thread_fake",
          turn_id: "turn_fake",
          usage: { input_tokens: 12, output_tokens: 8, cost_usd: 0 }
        };
      }
    }
  });
  await fs.writeFile(
    path.join(workspace, "README.md"),
    "# Chat MVP\n\n## Produto\n\nSharedBrain usa ContextPack antes do chat.\n",
    "utf8"
  );
  await platform.init();
  await platform.activate({ accepted: true });

  const result = await platform.chatTurn({
    project_id: "sharedbrain",
    authorized: true,
    message: "Explique como o chat deve usar ContextPack.",
    acceptance_criteria: ["mencionar memória auditável"]
  });

  assert.equal(result.context_pack.status, "ready");
  assert.equal(result.delivery.application, "sharedbrain-chat");
  assert.equal(result.user_message.role, "user");
  assert.equal(result.assistant_message.role, "assistant");
  assert.match(result.assistant_message.content, /Codex fake/);
  assert.equal(result.campaign.context_pack_id, result.context_pack.id);
  assert.equal(result.campaign.status, "ready");
  assert.match(observedPrompt, /CONTEXT_PACK_ID:/);
  assert.match(observedPrompt, /Não edite arquivos|Nao edite arquivos/);

  const runs = await platform.store.list(
    "runs",
    (row) => row.capture_source === "sharedbrain-chat"
  );
  assert.equal(runs.length, 1);
  assert.equal(runs[0].context_pack_id, result.context_pack.id);
  assert.equal(runs[0].campaign_id, result.campaign.id);
  const turns = await platform.store.list(
    "turns",
    (row) => row.run_id === runs[0].id
  );
  assert.equal(turns.length, 2);
  assert.ok(turns.some((turn) => turn.role === "user"));
  assert.ok(turns.some((turn) => turn.role === "agent"));

  const history = await platform.chatHistory({ project_id: "sharedbrain" });
  assert.equal(history.messages.length, 2);
  assert.ok(history.sessions.some((session) => session.id === result.session_id));
});

test("chat turn stores structured JSON response contract", async (t) => {
  const { workspace, platform } = await fixture(t, {
    chatRunner: {
      complete: async () => ({
        content: JSON.stringify({
          answer: "Resposta estruturada com ContextPack.",
          context_used: ["README.md", "ContextPack ready"],
          evidence: ["O projeto tem memoria auditavel."],
          next_actions: ["Abrir Workspace", "Gerar campanha UniBrain"],
          campaign_seed: {
            objective: "Refinar a resposta estruturada",
            specialists: ["architecture", "qa"],
            checkpoints: ["baseline", "review"]
          },
          risk_flags: []
        }),
        model: "fake-json-model",
        usage: { input_tokens: 10, output_tokens: 14, cost_usd: 0 }
      })
    }
  });
  await fs.writeFile(
    path.join(workspace, "README.md"),
    "# Structured Chat\n\nSharedBrain deve normalizar JSON de modelo local.\n",
    "utf8"
  );
  await platform.init();
  await platform.activate({ accepted: true });

  const result = await platform.chatTurn({
    project_id: "sharedbrain",
    authorized: true,
    message: "Responda no contrato estruturado."
  });

  assert.equal(result.assistant_message.content, "Resposta estruturada com ContextPack.");
  assert.equal(result.structured_response.source_format, "structured-json");
  assert.deepEqual(result.structured_response.context_used, [
    "README.md",
    "ContextPack ready"
  ]);
  assert.deepEqual(result.structured_response.campaign_seed.specialists, [
    "architecture",
    "qa"
  ]);
  assert.equal(
    result.assistant_message.structured_response.answer,
    "Resposta estruturada com ContextPack."
  );
  const runs = await platform.store.list(
    "runs",
    (row) => row.id === result.run.id
  );
  assert.equal(runs[0].structured_response.source_format, "structured-json");
  const turns = await platform.store.list(
    "turns",
    (row) => row.run_id === result.run.id && row.role === "agent"
  );
  assert.equal(turns[0].structured_response.source_format, "structured-json");
});

test("chat does not call external chats until a model is connected", async (t) => {
  const { workspace, platform } = await fixture(t);
  await fs.writeFile(
    path.join(workspace, "README.md"),
    "# Own Chat\n\n## Memory\n\nSharedBrain is the primary chat surface.\n",
    "utf8"
  );
  await platform.init();
  await platform.activate({ accepted: true });
  const status = await platform.chatStatus();
  assert.equal(status.provider, "none");
  assert.equal(status.connected, false);
  const before = await platform.store.list("context_packs");
  await assert.rejects(
    () =>
      platform.chatTurn({
        project_id: "sharedbrain",
        authorized: true,
        message: "Explique o foco do chat próprio."
      }),
    /Nenhum modelo conectado/
  );
  const after = await platform.store.list("context_packs");
  assert.equal(after.length, before.length);
});

test("chat model configuration never persists transient API keys", async (t) => {
  const { config, platform } = await fixture(t);
  await platform.init();
  const status = await platform.configureChat({
    provider: "openai-compatible",
    model: "preferred-model",
    base_url: "https://models.example.test/v1",
    api_key_env: "SHAREDBRAIN_TEST_MODEL_KEY",
    transient_api_key: "sk-test-secret-value"
  });
  assert.equal(status.provider, "openai-compatible");
  assert.equal(status.model, "preferred-model");
  assert.equal(status.connected, true);
  assert.equal(status.secret_persisted, false);
  const state = await fs.readFile(config.statePath, "utf8");
  assert.doesNotMatch(state, /sk-test-secret-value/);
  assert.match(state, /preferred-model/);
});

test("chat turn requires activation and explicit authorization", async (t) => {
  const { platform } = await fixture(t, {
    chatRunner: {
      complete: async () => {
        throw new Error("runner should not be called");
      }
    }
  });
  await platform.init();
  await assert.rejects(
    () =>
      platform.chatTurn({
        project_id: "sharedbrain",
        authorized: true,
        message: "Teste"
      }),
    /not activated/
  );
  await platform.activate({ accepted: true });
  await assert.rejects(
    () =>
      platform.chatTurn({
        project_id: "sharedbrain",
        message: "Teste"
      }),
    /explicit authorization/
  );
});

test("deactivation revokes consent without deleting accumulated memory", async (t) => {
  const { platform } = await fixture(t);
  await platform.init();
  await platform.activate({ accepted: true });
  const before = await platform.overview();
  const profile = await platform.deactivate();
  const after = await platform.overview();
  assert.equal(profile.active, false);
  assert.equal(after.profile.active, false);
  assert.equal(after.memory_units.length, before.memory_units.length);
  await assert.rejects(() => platform.syncWorkspace(), /not activated/);
});
