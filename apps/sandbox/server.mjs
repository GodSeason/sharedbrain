#!/usr/bin/env node
import http from "node:http";
import { loadSandboxConfig } from "../../packages/core/src/sandbox-config.mjs";
import { SandboxPlatform } from "../../packages/core/src/sandbox-platform.mjs";

const config = loadSandboxConfig();
const platform = new SandboxPlatform(config);
await platform.init();

function json(res, status, payload) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  res.end(JSON.stringify(payload, null, 2));
}

async function body(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1024 * 1024) {
      throw Object.assign(new Error("Sandbox request body exceeds 1 MiB"), {
        status: 413
      });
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
  if (!result) return null;
  return Object.fromEntries(
    names.map((name, index) => [
      name,
      decodeURIComponent(result[index + 1])
    ])
  );
}

async function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host ?? "localhost"}`);
  if (req.method === "GET" && url.pathname === "/health") {
    return json(res, 200, {
      ok: true,
      service: "sharedbrain-sandbox",
      profile: config.profile,
      synthetic_only: config.syntheticOnly,
      network_enabled: config.networkEnabled,
      sandbox_root: config.sandboxRoot,
      executor_probe: platform.executor.probe()
    });
  }
  if (req.method === "POST" && url.pathname === "/api/sandbox/demo") {
    return json(res, 201, await platform.runDemo());
  }
  if (req.method === "POST" && url.pathname === "/api/sandbox/scenarios") {
    return json(res, 201, await platform.generateScenario(await body(req)));
  }
  if (req.method === "POST" && url.pathname === "/api/sandbox/responses") {
    return json(
      res,
      201,
      await platform.ingestCompletedResponse(await body(req))
    );
  }
  if (req.method === "GET" && url.pathname === "/api/sandbox/catalog") {
    return json(
      res,
      200,
      await platform.catalog(
        url.searchParams.get("project_id") ?? config.defaultProjectId
      )
    );
  }
  if (req.method === "GET" && url.pathname === "/api/sandbox/overview") {
    return json(
      res,
      200,
      await platform.overview(
        url.searchParams.get("project_id") ?? config.defaultProjectId
      )
    );
  }
  const promote = match(
    url.pathname,
    "/api/sandbox/data-objects/:id/promote"
  );
  if (req.method === "POST" && promote) {
    const input = await body(req);
    return json(
      res,
      201,
      await platform.promoteDataObject(promote.id, input.target_layer)
    );
  }
  if (req.method === "POST" && url.pathname === "/api/sandbox/context-packs") {
    return json(res, 201, await platform.compileContext(await body(req)));
  }
  if (req.method === "POST" && url.pathname === "/api/sandbox/campaigns") {
    return json(res, 201, await platform.createCampaign(await body(req)));
  }
  const campaign = match(url.pathname, "/api/sandbox/campaigns/:id");
  if (req.method === "GET" && campaign) {
    return json(res, 200, await platform.campaignStatus(campaign.id));
  }
  const run = match(url.pathname, "/api/sandbox/campaigns/:id/run");
  if (req.method === "POST" && run) {
    return json(res, 202, await platform.runCampaign(run.id));
  }
  const satisfaction = match(
    url.pathname,
    "/api/sandbox/campaigns/:id/satisfaction"
  );
  if (req.method === "POST" && satisfaction) {
    return json(
      res,
      200,
      await platform.decideSatisfaction(satisfaction.id, await body(req))
    );
  }
  if (req.method === "POST" && url.pathname === "/api/sandbox/nodes") {
    return json(res, 201, await platform.registerNode(await body(req)));
  }
  if (req.method === "GET" && url.pathname === "/api/sandbox/jobs") {
    return json(res, 200, {
      jobs: await platform.store.list("compute_jobs"),
      results: await platform.store.list("job_results"),
      verifications: await platform.store.list("verifications")
    });
  }
  const executeJob = match(url.pathname, "/api/sandbox/jobs/:id/execute");
  if (req.method === "POST" && executeJob) {
    return json(res, 200, await platform.executeJob(executeJob.id));
  }
  const verifyResult = match(
    url.pathname,
    "/api/sandbox/results/:id/verify"
  );
  if (req.method === "POST" && verifyResult) {
    return json(res, 200, await platform.verifyResult(verifyResult.id));
  }
  if (req.method === "GET" && url.pathname === "/api/sandbox/rewards") {
    return json(
      res,
      200,
      await platform.rewards(
        url.searchParams.get("project_id") ?? config.defaultProjectId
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
      details:
        process.env.NODE_ENV === "production" ? undefined : error.stack
    });
  }
});

server.listen(config.port, config.host, () => {
  console.log(
    `SharedBrain synthetic sandbox listening on http://${config.host}:${config.port}`
  );
  console.log(`Isolated state: ${config.statePath}`);
});
