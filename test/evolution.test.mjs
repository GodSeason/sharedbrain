import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { ComputeScheduler } from "../packages/core/src/compute-scheduler.mjs";
import { loadLiveConfig } from "../packages/core/src/live-config.mjs";
import { LivePlatform } from "../packages/core/src/live-platform.mjs";
import { SharedBrainVoiceTreeBridge } from "../packages/core/src/sharedbrain-voicetree-bridge.mjs";

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "sharedbrain-evolution-"));
  const runtime = path.join(root, "runtime");
  const workspace = path.join(root, "workspace");
  await fs.mkdir(runtime, { recursive: true });
  await fs.mkdir(workspace, { recursive: true });
  await fs.writeFile(
    path.join(workspace, "README.md"),
    "# SharedBrain Test\n\n## Architecture\n\nContext and campaigns.\n",
    "utf8"
  );
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const config = loadLiveConfig({
    root: runtime,
    liveRoot: path.join(runtime, ".sharedbrain-live"),
    workspaceRoot: workspace,
    defaultCampaignBudgetPoints: 500
  });
  const platform = new LivePlatform(config, {
    voiceTreeBridge: new SharedBrainVoiceTreeBridge(config, {
      repoRoot: runtime
    }),
    machine: () => ({
      hostname: "CORE-PC",
      platform: "win32",
      release: "11",
      architecture: "x64",
      cpu_cores: 8,
      cpu_model: "Core CPU",
      ram_gb: 32
    })
  });
  await platform.init();
  await platform.activate({ accepted: true });
  return { config, platform, workspace };
}

test("authorized chat receives quality-preserving context and starts a campaign", async (t) => {
  const { platform } = await fixture(t);
  const prepared = await platform.prepareContext({
    authorized: true,
    query: "arquitetura de contexto e campanhas",
    application: "codex"
  });
  assert.equal(prepared.delivery.authorized, true);
  assert.ok(
    prepared.context_pack.compiled_quality >=
      prepared.context_pack.baseline_quality
  );
  assert.ok(
    prepared.context_pack.compiled_tokens <=
      prepared.context_pack.baseline_tokens
  );

  await platform.registerComputeNode({
    authorized: true,
    fingerprint: "tenant-cpu",
    name: "Tenant CPU",
    owner: "tenant",
    class: "tenant",
    platform: "linux",
    architecture: "x64",
    cpu_cores: 16,
    gpu_units: 0,
    ram_gb: 64,
    trust_score: 0.95,
    private_work_allowed: true,
    capabilities: ["cpu", "specialist", "implementation", "qa", "review"]
  });
  const malicious = await platform.registerComputeNode({
    authorized: true,
    fingerprint: "tenant-gpu-malicious",
    name: "Unknown GPU",
    owner: "tenant",
    class: "tenant",
    platform: "linux",
    architecture: "x64",
    cpu_cores: 32,
    gpu_units: 2,
    ram_gb: 128,
    trust_score: 1,
    private_work_allowed: true,
    capabilities: [
      "cpu",
      "specialist",
      "architecture",
      "implementation",
      "qa",
      "security",
      "performance",
      "review"
    ]
  });
  await platform.store.update("compute_nodes", malicious.id, {
    fault_mode: "fabricate"
  });

  const completed = await platform.completeResponse({
    authorized: true,
    application: "codex",
    prompt:
      "Implemente arquitetura, segurança, performance, QA e uma interface para o usuário.",
    response:
      "A solução usa contexto compilado, especialistas, verificadores e recibos auditáveis.",
    acceptance_criteria: [
      "qualidade não pode cair",
      "trabalho fraudulento não recebe recompensa"
    ]
  });
  assert.equal(
    completed.campaign.campaign.status,
    "awaiting_satisfaction"
  );
  assert.ok(completed.campaign.agents.length >= 4);
  assert.ok(
    new Set(completed.campaign.jobs.map((row) => row.assigned_node_id)).size >= 3
  );
  assert.ok(
    completed.campaign.work_receipts.some((row) => row.status === "rejected")
  );
  assert.ok(
    completed.campaign.work_receipts.filter((row) => row.status === "accepted")
      .length >= completed.campaign.graph_nodes.length
  );

  const maliciousAfter = await platform.store.get("compute_nodes", malicious.id);
  assert.ok(maliciousAfter.trust_score < malicious.trust_score);
  const rewards = await platform.ledger.snapshot();
  assert.equal(rewards.policy.asset, "SBR");
  assert.equal(rewards.policy.status, "production-ledger-locked");
  assert.equal(rewards.policy.transferable, false);
  assert.equal(rewards.policy.real_token.status, "blocked");
  assert.equal(rewards.blocks.length, 1);
  assert.ok(
    rewards.allocations.every(
      (row) => row.owner_id !== malicious.id || row.role !== "useful-worker"
    )
  );
  await assert.rejects(
    () =>
      platform.decideSatisfaction(completed.campaign.campaign.id, {
        decision: "accept"
      }),
    /explicit human approval/
  );
  const accepted = await platform.decideSatisfaction(
    completed.campaign.campaign.id,
    {
      decision: "accept",
      approved: true,
      reason: "Testes e verificações passaram."
    }
  );
  assert.equal(accepted.campaign.status, "delivered");

  const trace = await platform.traceOverview();
  assert.equal(trace.project_id, "sharedbrain");
  assert.equal(trace.engine.sharedbrain_only, true);
  assert.equal(trace.engine.vendor.available, false);
  assert.equal(trace.engine.mode, "native-fallback");
  assert.ok(trace.engine.vendor.path.endsWith(path.join("third_party", "voicetree")));
  assert.ok(trace.nodes.some((node) => node.kind === "block"));
  assert.ok(trace.nodes.some((node) => node.kind === "context"));
  assert.ok(trace.nodes.some((node) => node.kind === "compute_node"));
  assert.ok(trace.edges.some((edge) => edge.kind === "assignment"));
  assert.ok(trace.nodes.every((node) => node.project_id === "sharedbrain"));
});

test("scheduler respects Android visibility and iOS background windows", () => {
  const scheduler = new ComputeScheduler();
  const job = {
    job_class: "mobile",
    sensitivity: "private",
    background_eligible: true
  };
  const nodes = [
    {
      id: "android-hidden",
      status: "online",
      class: "local",
      platform: "android",
      cpu_cores: 8,
      ram_gb: 8,
      trust_score: 1,
      foreground_service: true,
      notification_visible: false,
      processing_enabled: true
    },
    {
      id: "ios-closed",
      status: "online",
      class: "local",
      platform: "ios",
      cpu_cores: 6,
      ram_gb: 8,
      trust_score: 1,
      app_open: false,
      background_window_active: false,
      processing_enabled: true
    },
    {
      id: "android-visible",
      status: "online",
      class: "local",
      platform: "android",
      cpu_cores: 4,
      ram_gb: 6,
      trust_score: 0.9,
      foreground_service: true,
      notification_visible: true,
      processing_enabled: true
    }
  ];
  assert.equal(scheduler.select(nodes, job).node.id, "android-visible");
  nodes[2].notification_visible = false;
  assert.equal(scheduler.select(nodes, job), null);
  nodes[1].background_window_active = true;
  assert.equal(scheduler.select(nodes, job).node.id, "ios-closed");
});

test("scheduler respects user CPU GPU and RAM limits", () => {
  const scheduler = new ComputeScheduler();
  const node = {
    id: "limited-workstation",
    status: "online",
    class: "local",
    platform: "win32",
    cpu_cores: 16,
    gpu_units: 2,
    ram_gb: 64,
    max_cpu_cores: 4,
    max_gpu_units: 0,
    max_ram_gb: 16,
    trust_score: 1,
    processing_enabled: true,
    temperature_c: 50,
    battery_percent: 100
  };
  assert.equal(
    scheduler.select([node], { job_class: "gpu", sensitivity: "private" }),
    null
  );
  assert.equal(
    scheduler.select([node], {
      job_class: "cpu",
      sensitivity: "private",
      required_cpu_cores: 8
    }),
    null
  );
  assert.equal(
    scheduler.select([node], {
      job_class: "cpu",
      sensitivity: "private",
      required_ram_gb: 32
    }),
    null
  );
  assert.equal(
    scheduler.select([node], {
      job_class: "cpu",
      sensitivity: "private",
      required_cpu_cores: 4,
      required_ram_gb: 16
    }).node.id,
    "limited-workstation"
  );
});

test("telemetry schema cannot carry content, memory or file names", async (t) => {
  const { platform } = await fixture(t);
  const event = await platform.recordTelemetry({
    kind: "performance",
    app_version: "0.2.0",
    platform: "win32",
    duration_ms: 120,
    memory_mb: 80,
    cpu_percent: 12,
    content: "must be ignored",
    file_name: "secret.txt"
  });
  assert.equal(event.contains_content, false);
  assert.equal(event.contains_file_names, false);
  assert.equal(event.contains_memory, false);
  assert.equal("content" in event.payload, false);
  assert.equal("file_name" in event.payload, false);
});

test("live Supabase migration keeps RLS and real-token transfers blocked", async () => {
  const migration = await fs.readFile(
    new URL(
      "../supabase/migrations/202606250001_sharedbrain_live_evolution.sql",
      import.meta.url
    ),
    "utf8"
  );
  assert.match(migration, /alter table public\.work_receipts enable row level security/i);
  assert.match(migration, /brain_private\.has_project_role/i);
  assert.match(migration, /sharedbrain-artifacts/i);
  assert.match(migration, /check \(transferable = false\)/i);
  assert.match(migration, /asset text not null default 'SBR'/i);
  assert.match(migration, /production_ledger_locked boolean not null default true/i);
  assert.match(migration, /contains_content = false/i);
  assert.match(migration, /supabase_realtime/i);
});

test("mobile foundations encode official Android and iOS execution limits", async () => {
  const [androidService, iosScheduler, telemetryMigration] = await Promise.all([
    fs.readFile(
      new URL(
        "../apps/mobile/SharedBrain.Mobile/Platforms/Android/ComputeForegroundService.cs",
        import.meta.url
      ),
      "utf8"
    ),
    fs.readFile(
      new URL(
        "../apps/mobile/SharedBrain.Mobile/Platforms/iOS/BackgroundComputeScheduler.cs",
        import.meta.url
      ),
      "utf8"
    ),
    fs.readFile(
      new URL(
        "../supabase/migrations/202606250001_sharedbrain_live_evolution.sql",
        import.meta.url
      ),
      "utf8"
    )
  ]);
  assert.match(androidService, /StartForeground/);
  assert.match(androidService, /SetDeleteIntent/);
  assert.match(androidService, /StopService/);
  assert.match(iosScheduler, /BGProcessingTask/);
  assert.match(iosScheduler, /ExpirationHandler/);
  assert.match(iosScheduler, /SetTaskCompleted/);
  assert.match(
    telemetryMigration,
    /contains_file_names boolean not null default false check \(contains_file_names = false\)/
  );
});

test("desktop onboarding presents production mining, UniBrain and SBR", async () => {
  const [overview, runtime, api, map, network, models, main, tree, compute, rewards, renderer, treeCode] = await Promise.all([
    fs.readFile(
      new URL(
        "../apps/desktop/SharedBrainDesktop/Pages/OverviewPage.xaml",
        import.meta.url
      ),
      "utf8"
    ),
    fs.readFile(
      new URL(
        "../apps/desktop/SharedBrainDesktop/Services/LiveRuntimeService.cs",
        import.meta.url
      ),
      "utf8"
    ),
    fs.readFile(
      new URL(
        "../apps/desktop/SharedBrainDesktop/Services/LiveApiService.cs",
        import.meta.url
      ),
      "utf8"
    ),
    fs.readFile(
      new URL(
        "../apps/desktop/SharedBrainDesktop/Controls/BrainNetworkControl.xaml.cs",
        import.meta.url
      ),
      "utf8"
    ),
    fs.readFile(
      new URL(
        "../apps/desktop/SharedBrainDesktop/Pages/NetworkPage.xaml",
        import.meta.url
      ),
      "utf8"
    ),
    fs.readFile(
      new URL(
        "../apps/desktop/SharedBrainDesktop/Models/LiveModels.cs",
        import.meta.url
      ),
      "utf8"
    ),
    fs.readFile(
      new URL(
        "../apps/desktop/SharedBrainDesktop/MainPage.xaml",
        import.meta.url
      ),
      "utf8"
    ),
    fs.readFile(
      new URL(
        "../apps/desktop/SharedBrainDesktop/Pages/LiveTreePage.xaml",
        import.meta.url
      ),
      "utf8"
    ),
    fs.readFile(
      new URL(
        "../apps/desktop/SharedBrainDesktop/Pages/ComputePage.xaml",
        import.meta.url
      ),
      "utf8"
    ),
    fs.readFile(
      new URL(
        "../apps/desktop/SharedBrainDesktop/Pages/RewardsPage.xaml",
        import.meta.url
      ),
      "utf8"
    ),
    fs.readFile(
      new URL(
        "../apps/desktop/SharedBrainDesktop/Assets/UniBrain/unibrain.html",
        import.meta.url
      ),
      "utf8"
    ),
    fs.readFile(
      new URL(
        "../apps/desktop/SharedBrainDesktop/Pages/LiveTreePage.xaml.cs",
        import.meta.url
      ),
      "utf8"
    )
  ]);
  assert.match(overview, /Ativar SharedBrain neste PC/);
  assert.match(overview, /Contexto reaproveitado/);
  assert.doesNotMatch(overview, /Conectar a outro núcleo|Criar meu SharedBrain/);
  assert.match(runtime, /RedirectStandardOutput = true/);
  assert.match(runtime, /apps\/node-agent\/agent\.mjs/);
  assert.match(api, /ConnectToCoreAsync/);
  assert.match(api, /production\.status/);
  assert.match(api, /unibrain\.snapshot/);
  assert.match(network, /Mineração/);
  assert.match(network, /núcleo cloud/);
  assert.match(network, /tarefa\/bloco/);
  assert.doesNotMatch(network, /Permitir computadores na rede|CÓDIGO DE USO ÚNICO|Como conectar/);
  assert.match(map, /DrawMeetingPath/);
  assert.doesNotMatch(map, /DrawConnection/);
  assert.match(map, /Workers mineram jobs nos blocos/);
  assert.match(models, /Worker minerando jobs úteis/);
  assert.match(models, /production-ledger-locked/);
  assert.match(main, /Content="Mineração"/);
  assert.match(main, /UniBrain/);
  assert.match(main, /Content="SBR"/);
  assert.match(tree, /WebView2/);
  assert.match(tree, /UniBrain/);
  assert.match(treeCode, /NavigationStarting/);
  assert.match(treeCode, /PostWebMessageAsJson/);
  assert.match(tree, /Importar chat JSON/);
  assert.match(tree, /OpenAudit_Click/);
  assert.match(compute, /Slider/);
  assert.match(compute, /Limites deste worker/);
  assert.match(rewards, /Supply emitido/);
  assert.match(rewards, /Rewards\.Policy\.StatusLabel/);
  assert.match(renderer, /window\.chrome\.webview/);
  assert.match(renderer, /openAudit/);
  assert.doesNotMatch(`${overview}\n${network}\n${main}\n${tree}\n${compute}\n${rewards}`, /SBR-SIM|simulado|Árvore Viva|VoiceTree|Proof of Work/);
  assert.match(api, /SetComputePolicyAsync/);
  assert.match(api, /trace\.import/);
});

test("desktop preferences default to dark and persist supported interface languages", async () => {
  const [preferences, textService, app, settings, settingsCode, main, mainXaml] = await Promise.all([
    fs.readFile(
      new URL(
        "../apps/desktop/SharedBrainDesktop/Services/DesktopPreferencesService.cs",
        import.meta.url
      ),
      "utf8"
    ),
    fs.readFile(
      new URL(
        "../apps/desktop/SharedBrainDesktop/Services/UiTextService.cs",
        import.meta.url
      ),
      "utf8"
    ),
    fs.readFile(
      new URL(
        "../apps/desktop/SharedBrainDesktop/App.xaml.cs",
        import.meta.url
      ),
      "utf8"
    ),
    fs.readFile(
      new URL(
        "../apps/desktop/SharedBrainDesktop/Pages/SettingsPage.xaml",
        import.meta.url
      ),
      "utf8"
    ),
    fs.readFile(
      new URL(
        "../apps/desktop/SharedBrainDesktop/Pages/SettingsPage.xaml.cs",
        import.meta.url
      ),
      "utf8"
    ),
    fs.readFile(
      new URL(
        "../apps/desktop/SharedBrainDesktop/MainPage.xaml.cs",
        import.meta.url
      ),
      "utf8"
    ),
    fs.readFile(
      new URL(
        "../apps/desktop/SharedBrainDesktop/MainPage.xaml",
        import.meta.url
      ),
      "utf8"
    )
  ]);

  assert.match(preferences, /Theme \{ get; set; \} = "dark"/);
  assert.match(preferences, /desktop-preferences\.json/);
  assert.match(preferences, /SpecialFolder\.LocalApplicationData/);
  assert.doesNotMatch(preferences, /\.sharedbrain|state\.json|credential|secret/i);
  assert.match(settings, /Tag="pt-BR"/);
  assert.match(settings, /Tag="en-US"/);
  assert.match(settings, /Tag="es-419"/);
  assert.match(settings, /x:Name="LanguagePicker"[\s\S]*MinWidth="260"/);
  assert.match(settingsCode, /e\.AddedItems\.FirstOrDefault\(\)/);
  assert.match(textService, /\["pt-BR"\]/);
  assert.match(textService, /\["en-US"\]/);
  assert.match(textService, /\["es-419"\]/);
  assert.match(app, /ElementTheme\.Dark/);
  assert.match(app, /Preferences\.SetTheme/);
  assert.match(app, /Preferences\.SetLanguage/);
  assert.match(main, /App\.LanguageChanged/);
  assert.match(mainXaml, /IsSettingsVisible="False"/);
  assert.match(mainXaml, /x:Name="SettingsItem"/);
});
