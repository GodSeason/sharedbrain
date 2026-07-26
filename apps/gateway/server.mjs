import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "../../packages/core/src/config.mjs";
import { nowIso } from "../../packages/core/src/ids.mjs";
import { createServices } from "../../packages/core/src/services.mjs";

const config = loadConfig();
const services = createServices(config);
await services.store.init();

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(moduleDir, "public");

function json(res, status, body) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  res.end(JSON.stringify(body));
}

async function body(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (!chunks.length) return {};
  const text = Buffer.concat(chunks).toString("utf8");
  if (String(req.headers["content-type"] ?? "").includes("ndjson")) {
    return text
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line));
  }
  return JSON.parse(text);
}

function headers(req) {
  return Object.fromEntries(
    Object.entries(req.headers).map(([key, value]) => [key, String(value ?? "")])
  );
}

function routeMatch(pathname, pattern) {
  const names = [];
  const regex = new RegExp(
    `^${pattern.replace(/:([A-Za-z_]+)/g, (_, name) => {
      names.push(name);
      return "([^/]+)";
    })}$`
  );
  const match = pathname.match(regex);
  if (!match) return null;
  return Object.fromEntries(
    names.map((name, index) => [name, decodeURIComponent(match[index + 1])])
  );
}

async function serveStatic(pathname, res) {
  const requested = pathname === "/" ? "index.html" : pathname.slice(1);
  const filePath = path.resolve(publicDir, requested);
  if (!filePath.startsWith(publicDir)) return false;
  try {
    const data = await fs.readFile(filePath);
    const type = filePath.endsWith(".html")
      ? "text/html"
      : filePath.endsWith(".js")
        ? "text/javascript"
        : filePath.endsWith(".css")
          ? "text/css"
          : "application/octet-stream";
    res.writeHead(200, { "content-type": `${type}; charset=utf-8` });
    res.end(data);
    return true;
  } catch {
    return false;
  }
}

async function handleApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/health") {
    return json(res, 200, {
      ok: true,
      service: "sharedbrain-gateway",
      version: "0.1.0",
      storage: config.storageDriver,
      litellm: await services.models.liteLlmHealth(),
      voicetree: await services.voicetree.health(),
      time: nowIso()
    });
  }

  const userId = await services.authorization.resolveUser(headers(req));

  if (req.method === "GET" && url.pathname === "/api/projects") {
    let projects = await services.store.list("projects");
    if (!services.authorization.isSystemAdmin(userId)) {
      const memberships = await services.store.list(
        "memberships",
        (row) => row.user_id === userId
      );
      const allowed = new Set(memberships.map((row) => row.project_id));
      projects = projects.filter((project) => allowed.has(project.id));
    }
    return json(res, 200, { projects });
  }

  if (req.method === "POST" && url.pathname === "/api/runs") {
    const input = await body(req);
    await services.authorization.requireProject(
      userId,
      input.project_id,
      "contributor"
    );
    await services.policy.assertExecutionAllowed({
      projectId: input.project_id,
      agent: input.agent ?? "codex",
      estimatedCostUsd: Number(input.estimated_cost_usd ?? 0)
    });
    const run = await services.store.create(
      "runs",
      {
        project_id: input.project_id,
        task_id: input.task_id ?? null,
        status: "queued",
        agent: input.agent ?? "codex",
        model: input.model ?? config.defaultModel,
        author_id: userId,
        prompt: input.prompt,
        classification: input.classification ?? "internal"
      },
      "run"
    );
    const turn = await services.store.create(
      "turns",
      {
        project_id: run.project_id,
        run_id: run.id,
        sequence: 1,
        role: "user",
        author_id: userId,
        content: input.prompt,
        status: "completed",
        classification: run.classification
      },
      "turn"
    );
    const archivePath = await services.archive.writeTurn({
      projectId: run.project_id,
      run,
      turn
    });
    await services.store.update("turns", turn.id, { archive_path: archivePath });
    const job = await services.queue.enqueue({
      project_id: run.project_id,
      type: `${run.agent}.run`,
      payload: { run_id: run.id },
      idempotency_key: `run:${run.id}`
    });
    await services.events.publish("run.queued", { run, job });
    return json(res, 202, { run, job });
  }

  if (req.method === "GET" && url.pathname === "/api/runs") {
    const projectId = url.searchParams.get("project_id");
    await services.authorization.requireProject(userId, projectId, "viewer");
    const runs = await services.store.list(
      "runs",
      (row) => row.project_id === projectId
    );
    return json(res, 200, {
      runs: runs.sort((a, b) => b.created_at.localeCompare(a.created_at))
    });
  }

  const runParams = routeMatch(url.pathname, "/api/runs/:id");
  if (req.method === "GET" && runParams) {
    const run = await services.store.get("runs", runParams.id);
    if (!run) return json(res, 404, { error: "Run not found" });
    await services.authorization.requireProject(userId, run.project_id, "viewer");
    const turns = await services.store.list(
      "turns",
      (row) => row.run_id === run.id
    );
    return json(res, 200, { run, turns });
  }

  if (req.method === "GET" && url.pathname === "/api/tasks") {
    const projectId = url.searchParams.get("project_id");
    await services.authorization.requireProject(userId, projectId, "viewer");
    const tasks = await services.store.list(
      "tasks",
      (row) => row.project_id === projectId
    );
    return json(res, 200, { tasks });
  }

  if (req.method === "GET" && url.pathname === "/api/workflows") {
    const projectId = url.searchParams.get("project_id");
    await services.authorization.requireProject(userId, projectId, "viewer");
    const workflows = await services.store.list(
      "workflows",
      (row) => row.project_id === projectId
    );
    return json(res, 200, {
      workflows: workflows.sort((a, b) =>
        b.created_at.localeCompare(a.created_at)
      )
    });
  }

  if (req.method === "GET" && url.pathname === "/api/graph-workflows") {
    const projectId = url.searchParams.get("project_id");
    await services.authorization.requireProject(userId, projectId, "viewer");
    const workflows = await services.store.list(
      "workflows",
      (row) => row.project_id === projectId && row.mode === "cooperative"
    );
    const graphWorkflows = [];
    for (const workflow of workflows) {
      graphWorkflows.push(await services.graph.status(workflow.id));
    }
    return json(res, 200, {
      workflows: graphWorkflows
        .filter(Boolean)
        .sort((a, b) =>
          b.workflow.created_at.localeCompare(a.workflow.created_at)
        )
    });
  }

  const graphWorkflow = routeMatch(
    url.pathname,
    "/api/graph-workflows/:id"
  );
  if (req.method === "GET" && graphWorkflow) {
    const status = await services.graph.status(graphWorkflow.id);
    if (!status) return json(res, 404, { error: "Workflow not found" });
    await services.authorization.requireProject(
      userId,
      status.workflow.project_id,
      "viewer"
    );
    return json(res, 200, status);
  }

  const planGraphWorkflow = routeMatch(
    url.pathname,
    "/api/graph-workflows/:id/plan"
  );
  if (req.method === "POST" && planGraphWorkflow) {
    const workflow = await services.store.get(
      "workflows",
      planGraphWorkflow.id
    );
    if (!workflow) return json(res, 404, { error: "Workflow not found" });
    await services.authorization.requireProject(
      userId,
      workflow.project_id,
      "contributor"
    );
    const job = await services.queue.enqueue({
      project_id: workflow.project_id,
      type: "graph.workflow.plan",
      payload: { workflow_id: workflow.id },
      idempotency_key: `graph-plan:${workflow.id}`,
      priority: 100,
      max_attempts: 2
    });
    return json(res, 202, { workflow, job });
  }

  if (
    req.method === "POST" &&
    url.pathname === "/api/graph-workflows/backlog/reclassify"
  ) {
    const input = await body(req);
    await services.authorization.requireProject(
      userId,
      input.project_id,
      "owner"
    );
    return json(
      res,
      202,
      await services.graph.enqueueBacklog(input.project_id)
    );
  }

  const cancelGraphWorkflow = routeMatch(
    url.pathname,
    "/api/graph-workflows/:id/cancel"
  );
  if (req.method === "POST" && cancelGraphWorkflow) {
    const workflow = await services.store.get(
      "workflows",
      cancelGraphWorkflow.id
    );
    if (!workflow) return json(res, 404, { error: "Workflow not found" });
    await services.authorization.requireProject(
      userId,
      workflow.project_id,
      "contributor"
    );
    const nodes = await services.store.list(
      "graph_nodes",
      (node) =>
        node.workflow_id === workflow.id &&
        !["delivered", "failed", "blocked", "cancelled"].includes(node.status)
    );
    for (const node of nodes) {
      await services.store.update("graph_nodes", node.id, {
        status: "cancelled",
        cancelled_at: nowIso()
      });
    }
    return json(res, 200, {
      workflow: await services.workflows.cancel(workflow.id, userId)
    });
  }

  const retryGraphWorkflow = routeMatch(
    url.pathname,
    "/api/graph-workflows/:id/retry"
  );
  if (req.method === "POST" && retryGraphWorkflow) {
    const workflow = await services.store.get(
      "workflows",
      retryGraphWorkflow.id
    );
    if (!workflow) return json(res, 404, { error: "Workflow not found" });
    await services.authorization.requireProject(
      userId,
      workflow.project_id,
      "contributor"
    );
    return json(res, 202, {
      workflow: await services.workflows.retry(workflow.id, userId)
    });
  }

  if (
    req.method === "GET" &&
    url.pathname === "/api/project-coordinators"
  ) {
    const projectId = url.searchParams.get("project_id");
    if (projectId) {
      await services.authorization.requireProject(userId, projectId, "viewer");
    } else if (!services.authorization.isSystemAdmin(userId)) {
      return json(res, 403, { error: "System admin required" });
    }
    const coordinators = await services.store.list(
      "project_coordinators",
      (row) => !projectId || row.project_id === projectId
    );
    const handoffs = await services.store.list(
      "handoffs",
      (row) => !projectId || row.project_id === projectId
    );
    return json(res, 200, { coordinators, handoffs });
  }

  const coordinatorHandoff = routeMatch(
    url.pathname,
    "/api/project-coordinators/:project_id/handoff"
  );
  if (req.method === "POST" && coordinatorHandoff) {
    await services.authorization.requireProject(
      userId,
      coordinatorHandoff.project_id,
      "contributor"
    );
    const input = await body(req);
    if (!String(input.summary ?? "").trim()) {
      return json(res, 400, { error: "summary is required" });
    }
    return json(
      res,
      202,
      await services.coordinators.enqueue({
        projectId: coordinatorHandoff.project_id,
        workflowId: input.workflow_id ?? null,
        originCaptureSessionId: input.origin_capture_session_id ?? null,
        summary: input.summary,
        sources: Array.isArray(input.sources) ? input.sources : []
      })
    );
  }

  if (req.method === "GET" && url.pathname === "/api/models") {
    const projectId = url.searchParams.get("project_id");
    if (projectId) {
      await services.authorization.requireProject(userId, projectId, "viewer");
    }
    return json(res, 200, {
      models: await services.modelRegistry.list({ projectId })
    });
  }

  const cancelWorkflow = routeMatch(
    url.pathname,
    "/api/workflows/:id/cancel"
  );
  if (req.method === "POST" && cancelWorkflow) {
    const workflow = await services.store.get(
      "workflows",
      cancelWorkflow.id
    );
    if (!workflow) return json(res, 404, { error: "Workflow not found" });
    await services.authorization.requireProject(
      userId,
      workflow.project_id,
      "contributor"
    );
    return json(res, 200, {
      workflow: await services.workflows.cancel(workflow.id, userId)
    });
  }

  const retryWorkflow = routeMatch(
    url.pathname,
    "/api/workflows/:id/retry"
  );
  if (req.method === "POST" && retryWorkflow) {
    const workflow = await services.store.get("workflows", retryWorkflow.id);
    if (!workflow) return json(res, 404, { error: "Workflow not found" });
    await services.authorization.requireProject(
      userId,
      workflow.project_id,
      "contributor"
    );
    return json(res, 202, {
      workflow: await services.workflows.retry(workflow.id, userId)
    });
  }

  if (
    req.method === "GET" &&
    ["/api/automation/policies", "/api/graph-automation/policies"].includes(
      url.pathname
    )
  ) {
    const projectId = url.searchParams.get("project_id");
    await services.authorization.requireProject(userId, projectId, "viewer");
    const rows = await services.store.list(
      "automation_policies",
      (row) => row.project_id === projectId
    );
    return json(res, 200, {
      policy:
        rows[0] ?? {
          project_id: projectId,
          enabled: false,
          allowed_pipelines: ["research", "organize", "delivery"],
          checks: [],
          auto_merge: true,
          auto_deploy: false,
          graph_enabled: false,
          max_agents: config.graphMaxAgents,
          max_depth: config.graphMaxDepth,
          max_refinement_rounds: config.graphMaxRefinementRounds
        }
    });
  }

  if (
    req.method === "PUT" &&
    ["/api/automation/policies", "/api/graph-automation/policies"].includes(
      url.pathname
    )
  ) {
    const input = await body(req);
    await services.authorization.requireProject(
      userId,
      input.project_id,
      "owner"
    );
    const policy = await services.store.upsert(
      "automation_policies",
      (row) => row.project_id === input.project_id,
      {
        project_id: input.project_id,
        enabled: input.enabled === true,
        allowed_pipelines:
          input.allowed_pipelines ?? ["research", "organize", "delivery"],
        checks: Array.isArray(input.checks) ? input.checks : [],
        check_timeout_ms: Number(input.check_timeout_ms ?? 900000),
        auto_merge: input.auto_merge !== false,
        auto_deploy: false,
        graph_enabled: input.graph_enabled ?? input.enabled === true,
        max_agents: Math.min(
          config.graphMaxAgents,
          Number(input.max_agents ?? config.graphMaxAgents)
        ),
        max_depth: Math.min(
          config.graphMaxDepth,
          Number(input.max_depth ?? config.graphMaxDepth)
        ),
        max_refinement_rounds: Math.min(
          config.graphMaxRefinementRounds,
          Number(
            input.max_refinement_rounds ??
              config.graphMaxRefinementRounds
          )
        ),
        updated_by: userId
      },
      "aut"
    );
    await services.events.publish("automation.policy_updated", {
      project_id: policy.project_id,
      policy
    });
    return json(res, 200, { policy });
  }

  if (req.method === "GET" && url.pathname === "/api/usage") {
    const projectId = url.searchParams.get("project_id");
    if (projectId) {
      await services.authorization.requireProject(userId, projectId, "viewer");
    } else if (!services.authorization.isSystemAdmin(userId)) {
      return json(res, 403, { error: "Global usage requires system admin" });
    }
    const summary = await services.ledger.summary(projectId);
    const events = await services.store.list(
      "usage_events",
      (row) => !projectId || row.project_id === projectId
    );
    return json(res, 200, {
      summary,
      events: events
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 100)
    });
  }

  if (
    req.method === "GET" &&
    url.pathname === "/api/provider-credentials"
  ) {
    if (!services.authorization.isSystemAdmin(userId)) {
      return json(res, 403, { error: "System admin required" });
    }
    return json(res, 200, {
      credentials: await services.credentials.list()
    });
  }

  if (
    req.method === "POST" &&
    url.pathname === "/api/provider-credentials"
  ) {
    if (!services.authorization.isSystemAdmin(userId)) {
      return json(res, 403, { error: "System admin required" });
    }
    const input = await body(req);
    if (input.confirm !== true) {
      return json(res, 400, {
        error: "confirm=true is required to store a provider secret"
      });
    }
    const credential = await services.credentials.set(
      input.provider,
      input.api_key,
      userId
    );
    await services.events.publish("provider.credential_updated", {
      provider: credential.provider,
      configured: true
    });
    return json(res, 201, { credential });
  }

  const providerCredential = routeMatch(
    url.pathname,
    "/api/provider-credentials/:provider"
  );
  if (req.method === "DELETE" && providerCredential) {
    if (!services.authorization.isSystemAdmin(userId)) {
      return json(res, 403, { error: "System admin required" });
    }
    const input = await body(req);
    if (input.confirm !== true) {
      return json(res, 400, {
        error: "confirm=true is required to delete a provider secret"
      });
    }
    return json(res, 200, {
      credential: await services.credentials.remove(
        providerCredential.provider
      )
    });
  }

  if (
    req.method === "POST" &&
    url.pathname === "/api/provider-credentials/test"
  ) {
    if (!services.authorization.isSystemAdmin(userId)) {
      return json(res, 403, { error: "System admin required" });
    }
    const input = await body(req);
    try {
      const result = await services.models.testProvider(input.provider);
      const credentials = await services.store.list(
        "provider_credentials",
        (row) => row.provider === input.provider
      );
      if (credentials[0]) {
        await services.store.update("provider_credentials", credentials[0].id, {
          last_tested_at: nowIso(),
          last_test_status: "ok"
        });
      }
      return json(res, 200, result);
    } catch (error) {
      const credentials = await services.store.list(
        "provider_credentials",
        (row) => row.provider === input.provider
      );
      if (credentials[0]) {
        await services.store.update("provider_credentials", credentials[0].id, {
          last_tested_at: nowIso(),
          last_test_status: "failed"
        });
      }
      throw error;
    }
  }

  if (req.method === "GET" && url.pathname === "/api/approvals") {
    const projectId = url.searchParams.get("project_id");
    await services.authorization.requireProject(userId, projectId, "viewer");
    return json(res, 200, {
      approvals: await services.store.list(
        "approvals",
        (row) => row.project_id === projectId
      )
    });
  }

  if (req.method === "GET" && url.pathname === "/api/capture/sources") {
    if (!services.authorization.isSystemAdmin(userId)) {
      return json(res, 403, { error: "System admin required" });
    }
    const sources = await services.store.list("capture_sources");
    const cursors = await services.store.list("capture_cursors");
    return json(res, 200, {
      sources: sources
        .map((source) => ({
          ...source,
          cursor: cursors.find((cursor) => cursor.source === source.id) ?? null
        }))
        .sort((a, b) => a.id.localeCompare(b.id))
    });
  }

  if (req.method === "GET" && url.pathname === "/api/capture/sessions") {
    const projectId = url.searchParams.get("project_id");
    if (projectId) {
      await services.authorization.requireProject(userId, projectId, "viewer");
    } else if (!services.authorization.isSystemAdmin(userId)) {
      return json(res, 403, { error: "System admin required" });
    }
    const source = url.searchParams.get("source");
    const sessions = await services.store.list(
      "capture_sessions",
      (row) =>
        (!projectId || row.project_id === projectId) &&
        (!source || row.source === source)
    );
    return json(res, 200, {
      sessions: sessions
        .sort((a, b) =>
          String(b.last_message_at ?? b.updated_at).localeCompare(
            String(a.last_message_at ?? a.updated_at)
          )
        )
        .slice(0, Number(url.searchParams.get("limit") ?? 200))
    });
  }

  if (req.method === "POST" && url.pathname === "/api/capture/ingest") {
    if (!services.authorization.isSystemAdmin(userId)) {
      return json(res, 403, { error: "System admin required" });
    }
    const input = await body(req);
    const batches = Array.isArray(input) ? input : [input];
    const results = [];
    for (const batch of batches) {
      results.push(
        await services.capture.ingest(batch, {
          historical: batch.historical === true
        })
      );
    }
    return json(res, 202, { results });
  }

  if (req.method === "POST" && url.pathname === "/api/capture/hints") {
    const input = await body(req);
    const source =
      input.source ??
      (String(input.hook_event_name ?? "").startsWith("session.")
        ? "opencode"
        : "claude-code");
    const request = await services.store.create(
      "capture_requests",
      {
        source,
        action: "scan",
        status: "pending",
        hint: {
          session_id: input.session_id ?? input.properties?.info?.id ?? null,
          transcript_path: input.transcript_path ?? null,
          cwd: input.cwd ?? input.directory ?? null,
          event: input.hook_event_name ?? input.type ?? null
        },
        requested_by: userId
      },
      "cpr"
    );
    return json(res, 202, { request_id: request.id });
  }

  if (req.method === "POST" && url.pathname === "/api/capture/backfill") {
    if (!services.authorization.isSystemAdmin(userId)) {
      return json(res, 403, { error: "System admin required" });
    }
    const input = await body(req);
    const request = await services.store.create(
      "capture_requests",
      {
        source: input.source ?? null,
        action: "backfill",
        status: "pending",
        requested_by: userId
      },
      "cpr"
    );
    return json(res, 202, { request });
  }

  const assignCapture = routeMatch(
    url.pathname,
    "/api/capture/sessions/:id/assign"
  );
  if (req.method === "POST" && assignCapture) {
    const input = await body(req);
    await services.authorization.requireProject(
      userId,
      input.project_id,
      "contributor"
    );
    const session = await services.capture.assignSession(
      assignCapture.id,
      input.project_id,
      userId
    );
    return json(res, 200, { session });
  }

  const retryCapture = routeMatch(
    url.pathname,
    "/api/capture/sessions/:id/retry"
  );
  if (req.method === "POST" && retryCapture) {
    const session = await services.store.get(
      "capture_sessions",
      retryCapture.id
    );
    if (!session) return json(res, 404, { error: "Capture session not found" });
    await services.authorization.requireProject(
      userId,
      session.project_id,
      "contributor"
    );
    const request = await services.store.create(
      "capture_requests",
      {
        source: session.source,
        external_session_id: session.external_session_id,
        action: "scan",
        status: "pending",
        requested_by: userId
      },
      "cpr"
    );
    return json(res, 202, { request });
  }

  if (req.method === "POST" && url.pathname === "/api/tasks") {
    const input = await body(req);
    await services.authorization.requireProject(
      userId,
      input.project_id,
      "contributor"
    );
    const task = await services.store.create(
      "tasks",
      {
        project_id: input.project_id,
        parent_id: input.parent_id ?? null,
        title: input.title,
        description: input.description ?? "",
        status: input.status ?? "ready",
        priority: input.priority ?? "normal",
        assigned_agent: input.assigned_agent ?? null,
        created_by: userId
      },
      "task"
    );
    await services.events.publish("task.created", task);
    return json(res, 201, { task });
  }

  if (req.method === "GET" && url.pathname === "/api/search") {
    const projectId = url.searchParams.get("project_id");
    const query = url.searchParams.get("q") ?? "";
    await services.authorization.requireProject(userId, projectId, "viewer");
    const hits = await services.search.search({
      projectId,
      query,
      includeShared: url.searchParams.get("shared") !== "false",
      limit: Number(url.searchParams.get("limit") ?? 20)
    });
    return json(res, 200, { hits });
  }

  if (req.method === "POST" && url.pathname === "/api/knowledge") {
    const input = await body(req);
    const targetProject = input.promote_to_shared ? "shared" : input.project_id;
    await services.authorization.requireProject(
      userId,
      input.project_id,
      "contributor"
    );
    const knowledge = await services.store.create(
      "knowledge",
      {
        project_id: targetProject,
        source_project_id: input.project_id,
        source_run_id: input.source_run_id ?? null,
        title: input.title,
        content: input.content,
        fact_status: input.fact_status ?? "confirmed",
        classification: input.promote_to_shared ? "shared" : "internal",
        validation: input.validation ?? [],
        limitations: input.limitations ?? [],
        curated_by: userId
      },
      "knw"
    );
    const archivePath = await services.archive.writeKnowledge({
      projectId: targetProject,
      knowledge
    });
    await services.store.update("knowledge", knowledge.id, {
      archive_path: archivePath
    });
    await services.events.publish("knowledge.created", knowledge);
    return json(res, 201, { knowledge, archive_path: archivePath });
  }

  if (req.method === "POST" && url.pathname === "/api/artifacts") {
    const input = await body(req);
    await services.authorization.requireProject(
      userId,
      input.project_id,
      "contributor"
    );
    const artifact = await services.store.create(
      "artifacts",
      {
        project_id: input.project_id,
        run_id: input.run_id ?? null,
        kind: input.kind ?? "file",
        path: input.path,
        sha256: input.sha256 ?? null,
        metadata: input.metadata ?? {},
        created_by: userId
      },
      "art"
    );
    return json(res, 201, { artifact });
  }

  if (req.method === "POST" && url.pathname === "/api/deployments") {
    const input = await body(req);
    await services.authorization.requireProject(
      userId,
      input.project_id,
      "maintainer"
    );
    const approval = await services.policy.requireApproval({
      projectId: input.project_id,
      action: input.action ?? "deployment.execute",
      requestedBy: userId,
      payload: input
    });
    if (approval.required) {
      return json(res, 202, { status: "awaiting_approval", ...approval });
    }
    const deployment = await services.store.create(
      "deployments",
      {
        project_id: input.project_id,
        environment: input.environment ?? "production",
        release: input.release,
        health_url: input.health_url,
        rollback_command: input.rollback_command,
        status: "queued",
        requested_by: userId
      },
      "dep"
    );
    const job = await services.queue.enqueue({
      project_id: input.project_id,
      type: "deployment.run",
      payload: { deployment_id: deployment.id },
      idempotency_key: `deployment:${deployment.id}`
    });
    return json(res, 202, { deployment, job });
  }

  const approvalParams = routeMatch(
    url.pathname,
    "/api/approvals/:id/decision"
  );
  if (req.method === "POST" && approvalParams) {
    const input = await body(req);
    const approval = await services.store.get("approvals", approvalParams.id);
    if (!approval) return json(res, 404, { error: "Approval not found" });
    await services.authorization.requireProject(
      userId,
      approval.project_id,
      "owner"
    );
    const updated = await services.store.update("approvals", approval.id, {
      status: input.decision === "approve" ? "approved" : "rejected",
      decided_by: userId,
      decision_reason: input.reason ?? "",
      decided_at: nowIso()
    });
    await services.events.publish("approval.decided", updated);
    return json(res, 200, { approval: updated });
  }

  if (req.method === "POST" && url.pathname === "/api/kill-switches") {
    const input = await body(req);
    if (input.scope !== "global") {
      await services.authorization.requireProject(
        userId,
        input.project_id,
        "owner"
      );
    } else if (!services.authorization.isSystemAdmin(userId)) {
      return json(res, 403, { error: "Global switch requires system admin" });
    }
    const killSwitch = await services.store.create(
      "kill_switches",
      {
        scope: input.scope,
        project_id: input.project_id ?? null,
        workflow_id: input.workflow_id ?? null,
        model: input.model ?? null,
        agent: input.agent ?? null,
        enabled: input.enabled !== false,
        reason: input.reason ?? "",
        created_by: userId
      },
      "ksw"
    );
    await services.events.publish("kill_switch.created", killSwitch);
    return json(res, 201, { kill_switch: killSwitch });
  }

  if (req.method === "GET" && url.pathname === "/api/events") {
    const projectId = url.searchParams.get("project_id");
    await services.authorization.requireProject(userId, projectId, "viewer");
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive"
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ project_id: projectId })}\n\n`);
    const unsubscribe = services.events.subscribe((event) => {
      const eventProject =
        event.payload?.project_id ??
        event.payload?.run?.project_id ??
        event.payload?.job?.project_id;
      if (eventProject && eventProject !== projectId) return;
      res.write(`id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    });
    const heartbeat = setInterval(() => res.write(": heartbeat\n\n"), 15000);
    req.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
    return;
  }

  return json(res, 404, { error: "Not found" });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host ?? "localhost"}`);
  try {
    if (url.pathname === "/health" || url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
      return;
    }
    if (!(await serveStatic(url.pathname, res))) {
      json(res, 404, { error: "Not found" });
    }
  } catch (error) {
    json(res, error.status ?? 500, {
      error: error.message,
      details: process.env.NODE_ENV === "production" ? undefined : error.stack
    });
  }
});

server.listen(config.port, config.host, () => {
  console.log(
    `SharedBrain gateway listening on http://${config.host}:${config.port}`
  );
});
