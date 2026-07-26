#!/usr/bin/env node
import readline from "node:readline";
import { loadLiveConfig } from "../../packages/core/src/live-config.mjs";
import { LivePlatform } from "../../packages/core/src/live-platform.mjs";

const config = loadLiveConfig();
const platform = new LivePlatform(config);
await platform.init();
await platform.setNetworkEnabled(false, { silent: true }).catch(() => {});

async function invoke(method, params = {}) {
  if (method === "health") {
    const overview = await platform.overview();
    return {
      ok: true,
      active: overview.profile.active,
      synthetic_only: false,
      network_enabled: overview.profile.network_enabled
    };
  }
  if (method === "overview") return platform.overview();
  if (method === "production.status") return platform.productionStatus();
  if (method === "cloud.status") return platform.cloudStatus();
  if (method === "trace.overview") return platform.traceOverview();
  if (method === "chat.status") return platform.chatStatus();
  if (method === "chat.configure") return platform.configureChat(params);
  if (method === "chat.history") return platform.chatHistory(params);
  if (method === "chat.turn") return platform.chatTurn(params);
  if (method === "workspace.files.list") return platform.workspaceFiles(params);
  if (method === "workspace.file.read") return platform.workspaceFileRead(params);
  if (method === "workspace.search") return platform.workspaceSearch(params);
  if (method === "workspace.diff.preview") return platform.workspaceDiffPreview(params);
  if (method === "workspace.patch.propose") return platform.workspacePatchPropose(params);
  if (method === "workspace.patch.apply") return platform.workspacePatchApply(params);
  if (method === "workspace.terminal.spawn") return platform.workspaceTerminalSpawn(params);
  if (method === "job.checkpoint.create") return platform.createJobCheckpoint(params);
  if (method === "job.checkpoint.list") return platform.listJobCheckpoints(params);
  if (method === "local.models.catalog") return platform.localModelCatalog();
  if (method === "local.models.recommend") return platform.recommendLocalModels();
  if (method === "local.models.install") return platform.installLocalModel(params);
  if (method === "local.models.status") return platform.localModelStatus();
  if (method === "local.models.start") return platform.startLocalModel(params);
  if (method === "local.models.stop") return platform.stopLocalModel(params);
  if (method === "local.models.benchmark") return platform.benchmarkLocalModel(params);
  if (method === "cloud.models.catalog") return platform.cloudModelsCatalog();
  if (method === "cloud.models.configure") return platform.configureCloudModel(params);
  if (method === "cloud.models.status") return platform.cloudModelsStatus();
  if (method === "moe.policy.get") return platform.moePolicyGet();
  if (method === "moe.policy.set") return platform.moePolicySet(params);
  if (method === "moe.route.preview") return platform.moeRoutePreview(params);
  if (method === "moe.invocations.history") return platform.moeInvocationHistory(params);
  if (method === "unibrain.snapshot") return platform.uniBrainSnapshot();
  if (method === "unibrain.terminal.spawn") return platform.spawnUniBrainTerminal(params);
  if (method === "source.import") return platform.importAuthorizedSource(params);
  if (method === "trace.import") return platform.importTrace(params);
  if (method === "activate") return platform.activate(params);
  if (method === "deactivate") return platform.deactivate();
  if (method === "sync") return platform.syncWorkspace();
  if (method === "pairing.create") return platform.createPairingCode();
  if (method === "network.enable") return platform.setNetworkEnabled(true);
  if (method === "network.disable") return platform.setNetworkEnabled(false);
  if (method === "context.prepare") return platform.prepareContext(params);
  if (method === "response.complete") return platform.completeResponse(params);
  if (method === "campaign.status") return platform.campaignStatus(params.campaign_id);
  if (method === "campaign.run") return platform.runCampaign(params.campaign_id);
  if (method === "campaign.decide") {
    return platform.decideSatisfaction(params.campaign_id, params);
  }
  if (method === "compute.node.register") return platform.registerComputeNode(params);
  if (method === "compute.policy") {
    return platform.setResourcePolicy(params.node_id, params);
  }
  if (method === "memory.forget") {
    return platform.forgetMemory(params.memory_unit_id, params);
  }
  if (method === "telemetry.record") return platform.recordTelemetry(params);
  if (method === "reward.snapshot" || method === "rewards.snapshot") {
    return platform.ledger.snapshot();
  }
  throw new Error(`Unknown live RPC method: ${method}`);
}

const lines = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
  terminal: false
});

let chain = Promise.resolve();
lines.on("line", (line) => {
  chain = chain.then(async () => {
    let request;
    try {
      request = JSON.parse(line);
      const result = await invoke(request.method, request.params);
      process.stdout.write(`${JSON.stringify({ id: request.id, ok: true, result })}\n`);
    } catch (error) {
      process.stdout.write(
        `${JSON.stringify({
          id: request?.id ?? null,
          ok: false,
          error: error.message
        })}\n`
      );
    }
  });
});
