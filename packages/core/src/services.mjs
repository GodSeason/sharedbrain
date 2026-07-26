import { Authorization } from "./authorization.mjs";
import { CodexAppServer } from "./codex-app-server.mjs";
import { CoordinatorService } from "./coordinator-service.mjs";
import { CaptureService } from "./capture-service.mjs";
import { BudgetLedger } from "./budget-ledger.mjs";
import { CredentialStore } from "./credential-store.mjs";
import { DashboardWriter } from "./dashboard.mjs";
import { EventBus } from "./event-bus.mjs";
import { FileStore } from "./file-store.mjs";
import { GitSync } from "./git-sync.mjs";
import { GitScheduler } from "./git-scheduler.mjs";
import { GraphOrchestrator } from "./graph-orchestrator.mjs";
import { MarkdownArchive } from "./markdown-archive.mjs";
import { ModelGateway } from "./model-gateway.mjs";
import { ModelRegistry } from "./model-registry.mjs";
import { PolicyEngine } from "./policy.mjs";
import { DurableQueue } from "./queue.mjs";
import { SearchService } from "./search.mjs";
import { SupabaseQueue } from "./supabase-queue.mjs";
import { SupabaseStore } from "./supabase-store.mjs";
import { VaultWatcher } from "./vault-watcher.mjs";
import { WorkflowService } from "./workflow-service.mjs";
import { WorkflowRunner } from "./workflow-runner.mjs";
import { VoiceTreeClient } from "./voicetree-client.mjs";

export function createServices(config) {
  const store =
    config.storageDriver === "supabase"
      ? new SupabaseStore(config)
      : new FileStore(config);
  const events = new EventBus(config);
  const credentials = new CredentialStore(config, store);
  const modelRegistry = new ModelRegistry(store, config);
  const ledger = new BudgetLedger(store, config, events);
  const queue =
    config.storageDriver === "supabase"
      ? new SupabaseQueue(config, events)
      : new DurableQueue(store, config, events);
  const dashboard = new DashboardWriter(config, store, ledger);
  const gitScheduler = new GitScheduler(queue, config);
  const workflows = new WorkflowService(
    config,
    store,
    queue,
    events,
    dashboard,
    gitScheduler
  );
  const services = {
    config,
    store,
    events,
    credentials,
    ledger,
    authorization: new Authorization(store, config),
    policy: new PolicyEngine(store),
    archive: new MarkdownArchive(config),
    search: new SearchService(config),
    queue,
    git: new GitSync(config.root),
    modelRegistry,
    models: new ModelGateway(config, credentials, modelRegistry),
    voicetree: new VoiceTreeClient(config),
    dashboard,
    gitScheduler,
    workflows,
    createWatcher: () => new VaultWatcher(config, workflows, gitScheduler),
    createCodex: (options = {}) =>
      new CodexAppServer({
        command: options.command ?? config.codexCommand,
        commandPrefix:
          options.commandPrefix ?? config.codexCommandPrefix,
        cwd: options.cwd,
        model: options.model ?? config.defaultModel,
        env: {
          ...process.env,
          ...options.env
        }
      })
  };
  services.workflowRunner = new WorkflowRunner(services);
  services.coordinators = new CoordinatorService(services);
  services.graph = new GraphOrchestrator(services);
  services.capture = new CaptureService(services);
  return services;
}
