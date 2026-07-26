#!/usr/bin/env node
import http from "node:http";
import { loadLiveConfig } from "../../packages/core/src/live-config.mjs";
import { LivePlatform } from "../../packages/core/src/live-platform.mjs";

const config = loadLiveConfig();
const platform = new LivePlatform(config);
await platform.init();

function json(res, status, payload) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  });
  res.end(JSON.stringify(payload, null, 2));
}

async function body(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1024 * 1024) {
      throw Object.assign(new Error("Request body exceeds 1 MiB"), { status: 413 });
    }
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function match(pathname, pattern) {
  const names = [];
  const regex = new RegExp(
    `^${pattern.replace(/:([A-Za-z_]+)/g, (_, name) => {
      names.push(name);
      return "([^/]+)";
    })}$`
  );
  const result = pathname.match(regex);
  return result
    ? Object.fromEntries(names.map((name, index) => [name, decodeURIComponent(result[index + 1])]))
    : null;
}

function isLoopback(req) {
  const address = req.socket.remoteAddress ?? "";
  return (
    (!address && Boolean(process.env.SHAREDBRAIN_LIVE_PIPE)) ||
    address === "127.0.0.1" ||
    address === "::1" ||
    address.endsWith(":127.0.0.1")
  );
}

function requireLocal(req) {
  if (!isLoopback(req)) {
    throw Object.assign(new Error("This operation is available only on the coordinator"), { status: 403 });
  }
}

function bearer(req) {
  const value = String(req.headers.authorization ?? "");
  return value.toLowerCase().startsWith("bearer ") ? value.slice(7) : "";
}

let lanServer = null;

async function enableLanServer() {
  if (lanServer) return { enabled: true, port: config.networkPort };
  lanServer = http.createServer(async (req, res) => {
    try {
      await handle(req, res);
    } catch (error) {
      json(res, error.status ?? 500, {
        error: error.message,
        details: process.env.NODE_ENV === "production" ? undefined : error.stack
      });
    }
  });
  await new Promise((resolve, reject) => {
    lanServer.once("error", reject);
    lanServer.listen(config.networkPort, "0.0.0.0", resolve);
  });
  await platform.setNetworkEnabled(true);
  return { enabled: true, port: config.networkPort };
}

async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host ?? "localhost"}`);
  if (req.method === "GET" && url.pathname === "/health") {
    const overview = await platform.overview();
    return json(res, 200, {
      ok: true,
      service: "sharedbrain-live",
      profile: config.profile,
      active: overview.profile.active,
      synthetic_only: false,
      network_enabled: overview.profile.network_enabled
    });
  }
  if (req.method === "GET" && url.pathname === "/api/live/overview") {
    requireLocal(req);
    return json(res, 200, await platform.overview());
  }
  if (req.method === "GET" && url.pathname === "/api/live/trace") {
    requireLocal(req);
    return json(res, 200, await platform.traceOverview());
  }
  if (req.method === "POST" && url.pathname === "/api/live/trace/import") {
    requireLocal(req);
    return json(res, 201, await platform.importTrace(await body(req)));
  }
  if (req.method === "POST" && url.pathname === "/api/live/source/import") {
    requireLocal(req);
    return json(res, 201, await platform.importAuthorizedSource(await body(req)));
  }
  if (req.method === "POST" && url.pathname === "/api/live/activate") {
    requireLocal(req);
    return json(res, 201, await platform.activate(await body(req)));
  }
  if (req.method === "POST" && url.pathname === "/api/live/deactivate") {
    requireLocal(req);
    return json(res, 200, await platform.deactivate());
  }
  if (req.method === "POST" && url.pathname === "/api/live/sync") {
    requireLocal(req);
    return json(res, 200, await platform.syncWorkspace());
  }
  if (req.method === "POST" && url.pathname === "/api/live/pairing-codes") {
    requireLocal(req);
    return json(res, 201, await platform.createPairingCode());
  }
  if (req.method === "POST" && url.pathname === "/api/live/network/enable") {
    requireLocal(req);
    return json(res, 200, await enableLanServer());
  }
  if (req.method === "POST" && url.pathname === "/api/live/context/prepare") {
    requireLocal(req);
    return json(res, 201, await platform.prepareContext(await body(req)));
  }
  if (req.method === "POST" && url.pathname === "/api/live/responses/complete") {
    requireLocal(req);
    return json(res, 201, await platform.completeResponse(await body(req)));
  }
  if (req.method === "GET" && url.pathname === "/api/live/chat/status") {
    requireLocal(req);
    return json(res, 200, await platform.chatStatus());
  }
  if (req.method === "POST" && url.pathname === "/api/live/chat/configure") {
    requireLocal(req);
    return json(res, 200, await platform.configureChat(await body(req)));
  }
  if (req.method === "GET" && url.pathname === "/api/live/chat/history") {
    requireLocal(req);
    return json(res, 200, await platform.chatHistory({
      project_id: url.searchParams.get("project_id") || undefined,
      session_id: url.searchParams.get("session_id") || "",
      limit: Number(url.searchParams.get("limit") || 80)
    }));
  }
  if (req.method === "POST" && url.pathname === "/api/live/chat/turn") {
    requireLocal(req);
    return json(res, 201, await platform.chatTurn(await body(req)));
  }
  if (req.method === "GET" && url.pathname === "/api/live/workspace/files") {
    requireLocal(req);
    return json(res, 200, await platform.workspaceFiles({
      limit: Number(url.searchParams.get("limit") || 2500)
    }));
  }
  if (req.method === "POST" && url.pathname === "/api/live/workspace/file") {
    requireLocal(req);
    return json(res, 200, await platform.workspaceFileRead(await body(req)));
  }
  if (req.method === "POST" && url.pathname === "/api/live/workspace/search") {
    requireLocal(req);
    return json(res, 200, await platform.workspaceSearch(await body(req)));
  }
  if (req.method === "POST" && url.pathname === "/api/live/workspace/diff") {
    requireLocal(req);
    return json(res, 201, await platform.workspaceDiffPreview(await body(req)));
  }
  if (req.method === "POST" && url.pathname === "/api/live/workspace/patch/apply") {
    requireLocal(req);
    return json(res, 200, await platform.workspacePatchApply(await body(req)));
  }
  if (req.method === "POST" && url.pathname === "/api/live/workspace/terminal") {
    requireLocal(req);
    return json(res, 201, await platform.workspaceTerminalSpawn(await body(req)));
  }
  if (req.method === "GET" && url.pathname === "/api/live/job-checkpoints") {
    requireLocal(req);
    return json(res, 200, await platform.listJobCheckpoints({
      job_id: url.searchParams.get("job_id") || ""
    }));
  }
  if (req.method === "POST" && url.pathname === "/api/live/job-checkpoints") {
    requireLocal(req);
    return json(res, 201, await platform.createJobCheckpoint(await body(req)));
  }
  if (req.method === "GET" && url.pathname === "/api/live/local-models/catalog") {
    requireLocal(req);
    return json(res, 200, await platform.localModelCatalog());
  }
  if (req.method === "GET" && url.pathname === "/api/live/local-models/status") {
    requireLocal(req);
    return json(res, 200, await platform.localModelStatus());
  }
  if (req.method === "GET" && url.pathname === "/api/live/local-models/recommend") {
    requireLocal(req);
    return json(res, 200, await platform.recommendLocalModels());
  }
  if (req.method === "POST" && url.pathname === "/api/live/local-models/install") {
    requireLocal(req);
    return json(res, 201, await platform.installLocalModel(await body(req)));
  }
  if (req.method === "POST" && url.pathname === "/api/live/local-models/start") {
    requireLocal(req);
    return json(res, 200, await platform.startLocalModel(await body(req)));
  }
  if (req.method === "POST" && url.pathname === "/api/live/local-models/stop") {
    requireLocal(req);
    return json(res, 200, await platform.stopLocalModel(await body(req)));
  }
  if (req.method === "POST" && url.pathname === "/api/live/local-models/benchmark") {
    requireLocal(req);
    return json(res, 200, await platform.benchmarkLocalModel(await body(req)));
  }
  if (req.method === "GET" && url.pathname === "/api/live/cloud-models/catalog") {
    requireLocal(req);
    return json(res, 200, await platform.cloudModelsCatalog());
  }
  if (req.method === "GET" && url.pathname === "/api/live/cloud-models/status") {
    requireLocal(req);
    return json(res, 200, await platform.cloudModelsStatus());
  }
  if (req.method === "POST" && url.pathname === "/api/live/cloud-models/configure") {
    requireLocal(req);
    return json(res, 200, await platform.configureCloudModel(await body(req)));
  }
  if (req.method === "GET" && url.pathname === "/api/live/moe/policy") {
    requireLocal(req);
    return json(res, 200, await platform.moePolicyGet());
  }
  if (req.method === "POST" && url.pathname === "/api/live/moe/policy") {
    requireLocal(req);
    return json(res, 200, await platform.moePolicySet(await body(req)));
  }
  if (req.method === "POST" && url.pathname === "/api/live/moe/route-preview") {
    requireLocal(req);
    return json(res, 200, await platform.moeRoutePreview(await body(req)));
  }
  if (req.method === "GET" && url.pathname === "/api/live/moe/invocations") {
    requireLocal(req);
    return json(res, 200, await platform.moeInvocationHistory({
      limit: Number(url.searchParams.get("limit") || 80)
    }));
  }
  if (req.method === "POST" && url.pathname === "/api/live/compute/nodes") {
    requireLocal(req);
    return json(res, 201, await platform.registerComputeNode(await body(req)));
  }
  const resourcePolicy = match(
    url.pathname,
    "/api/live/compute/nodes/:id/policy"
  );
  if (req.method === "POST" && resourcePolicy) {
    requireLocal(req);
    return json(
      res,
      200,
      await platform.setResourcePolicy(resourcePolicy.id, await body(req))
    );
  }
  const campaignStatus = match(url.pathname, "/api/live/campaigns/:id");
  if (req.method === "GET" && campaignStatus) {
    requireLocal(req);
    return json(res, 200, await platform.campaignStatus(campaignStatus.id));
  }
  const campaignRun = match(url.pathname, "/api/live/campaigns/:id/run");
  if (req.method === "POST" && campaignRun) {
    requireLocal(req);
    return json(res, 200, await platform.runCampaign(campaignRun.id));
  }
  const campaignDecision = match(
    url.pathname,
    "/api/live/campaigns/:id/satisfaction"
  );
  if (req.method === "POST" && campaignDecision) {
    requireLocal(req);
    return json(
      res,
      200,
      await platform.decideSatisfaction(campaignDecision.id, await body(req))
    );
  }
  const memoryForget = match(url.pathname, "/api/live/memory/:id/forget");
  if (req.method === "POST" && memoryForget) {
    requireLocal(req);
    return json(
      res,
      200,
      await platform.forgetMemory(memoryForget.id, await body(req))
    );
  }
  if (req.method === "POST" && url.pathname === "/api/live/telemetry") {
    requireLocal(req);
    return json(res, 201, await platform.recordTelemetry(await body(req)));
  }
  if (req.method === "GET" && url.pathname === "/api/live/rewards") {
    requireLocal(req);
    return json(res, 200, await platform.ledger.snapshot());
  }
  if (req.method === "POST" && url.pathname === "/api/live/nodes/enroll") {
    return json(res, 201, await platform.enrollNode(await body(req)));
  }
  const heartbeat = match(url.pathname, "/api/live/nodes/:id/heartbeat");
  if (req.method === "POST" && heartbeat) {
    return json(
      res,
      200,
      await platform.heartbeat(heartbeat.id, bearer(req), await body(req))
    );
  }
  const nodeJobs = match(url.pathname, "/api/live/nodes/:id/jobs");
  if (req.method === "GET" && nodeJobs) {
    return json(
      res,
      200,
      { jobs: await platform.claimJobs(nodeJobs.id, bearer(req)) }
    );
  }
  const jobCheckpoint = match(
    url.pathname,
    "/api/live/nodes/:node_id/jobs/:job_id/checkpoints"
  );
  if (req.method === "POST" && jobCheckpoint) {
    return json(
      res,
      201,
      await platform.recordJobCheckpoint(
        jobCheckpoint.node_id,
        bearer(req),
        jobCheckpoint.job_id,
        await body(req)
      )
    );
  }
  const jobResult = match(
    url.pathname,
    "/api/live/nodes/:node_id/jobs/:job_id/result"
  );
  if (req.method === "POST" && jobResult) {
    return json(
      res,
      201,
      await platform.submitJobResult(
        jobResult.node_id,
        bearer(req),
        jobResult.job_id,
        await body(req)
      )
    );
  }
  return json(res, 404, { error: "Not found" });
}

const server = http.createServer(async (req, res) => {
  try {
    await handle(req, res);
  } catch (error) {
    json(res, error.status ?? 500, {
      error: error.message,
      details: process.env.NODE_ENV === "production" ? undefined : error.stack
    });
  }
});

const pipeName = process.env.SHAREDBRAIN_LIVE_PIPE;
if (pipeName) {
  const pipePath = process.platform === "win32"
    ? `\\\\.\\pipe\\${pipeName}`
    : pipeName;
  server.listen(pipePath, () => {
    console.log(`SharedBrain live coordinator listening on pipe ${pipeName}`);
    console.log(`Authorized workspace: ${config.workspaceRoot}`);
  });
} else {
  server.listen(config.port, config.host, () => {
    console.log(`SharedBrain live coordinator listening on ${config.host}:${config.port}`);
    console.log(`Authorized workspace: ${config.workspaceRoot}`);
  });
}
