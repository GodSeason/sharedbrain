#!/usr/bin/env node
import readline from "node:readline";
import { loadConfig } from "../../packages/core/src/config.mjs";
import { loadLiveConfig } from "../../packages/core/src/live-config.mjs";

const config = loadConfig();
const liveConfig = loadLiveConfig({ root: config.root });
const input = readline.createInterface({ input: process.stdin });

const tools = [
  {
    name: "brain.search",
    description: "Search the current project and optional shared knowledge.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        query: { type: "string" },
        include_shared: { type: "boolean" }
      },
      required: ["project_id", "query"]
    }
  },
  {
    name: "brain.context",
    description: "Return project runs, tasks, and search context.",
    inputSchema: {
      type: "object",
      properties: { project_id: { type: "string" }, query: { type: "string" } },
      required: ["project_id"]
    }
  },
  {
    name: "brain.task",
    description: "Create a project task.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        title: { type: "string" },
        description: { type: "string" }
      },
      required: ["project_id", "title"]
    }
  },
  {
    name: "brain.run",
    description: "Queue an agent run in an authorized project.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        prompt: { type: "string" },
        agent: { type: "string" }
      },
      required: ["project_id", "prompt"]
    }
  },
  {
    name: "brain.knowledge",
    description: "Create project knowledge or promote sanitized knowledge.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        title: { type: "string" },
        content: { type: "string" },
        promote_to_shared: { type: "boolean" }
      },
      required: ["project_id", "title", "content"]
    }
  },
  {
    name: "brain.artifact",
    description: "Register an artifact produced by an agent run.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        run_id: { type: "string" },
        path: { type: "string" },
        kind: { type: "string" }
      },
      required: ["project_id", "path"]
    }
  },
  {
    name: "brain.workflow",
    description: "List, retry, or cancel automatic workflows.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        action: { type: "string", enum: ["list", "retry", "cancel"] },
        workflow_id: { type: "string" }
      },
      required: ["project_id", "action"]
    }
  },
  {
    name: "brain.usage",
    description: "Return measured project usage and budget reservations.",
    inputSchema: {
      type: "object",
      properties: { project_id: { type: "string" } },
      required: ["project_id"]
    }
  },
  {
    name: "brain.graph.plan",
    description: "Queue cooperative DAG planning for a workflow.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        workflow_id: { type: "string" }
      },
      required: ["project_id", "workflow_id"]
    }
  },
  {
    name: "brain.graph.execute",
    description: "Plan and execute a cooperative graph workflow.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        workflow_id: { type: "string" }
      },
      required: ["project_id", "workflow_id"]
    }
  },
  {
    name: "brain.graph.status",
    description: "Return DAG nodes, terminals, dependencies and handoffs.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        workflow_id: { type: "string" }
      },
      required: ["project_id", "workflow_id"]
    }
  },
  {
    name: "brain.graph.cancel",
    description: "Cancel a cooperative workflow and pending graph nodes.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        workflow_id: { type: "string" }
      },
      required: ["project_id", "workflow_id"]
    }
  },
  {
    name: "brain.coordinator",
    description: "Return the persistent Codex coordinator for a project.",
    inputSchema: {
      type: "object",
      properties: { project_id: { type: "string" } },
      required: ["project_id"]
    }
  },
  {
    name: "brain.handoff",
    description: "Queue a verified result for the project coordinator.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string" },
        workflow_id: { type: "string" },
        summary: { type: "string" },
        sources: { type: "array", items: { type: "string" } }
      },
      required: ["project_id", "summary"]
    }
  },
  {
    name: "brain.context.prepare",
    description:
      "Compile and return economical context for an explicitly authorized conversation.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string", const: "sharedbrain" },
        query: { type: "string" },
        application: { type: "string" },
        external_session_id: { type: "string" },
        acceptance_criteria: { type: "array", items: { type: "string" } },
        authorized: { type: "boolean", const: true }
      },
      required: ["project_id", "query", "authorized"]
    }
  },
  {
    name: "brain.response.complete",
    description:
      "Persist a visible authorized prompt/response and create its continuous improvement campaign.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string", const: "sharedbrain" },
        prompt: { type: "string" },
        response: { type: "string" },
        objective: { type: "string" },
        application: { type: "string" },
        external_session_id: { type: "string" },
        acceptance_criteria: { type: "array", items: { type: "string" } },
        sources: { type: "array", items: { type: "string" } },
        auto_run: { type: "boolean" },
        authorized: { type: "boolean", const: true }
      },
      required: ["project_id", "prompt", "response", "authorized"]
    }
  },
  {
    name: "brain.campaign",
    description:
      "Inspect, run, accept, reopen or elevate a SharedBrain improvement campaign.",
    inputSchema: {
      type: "object",
      properties: {
        project_id: { type: "string", const: "sharedbrain" },
        campaign_id: { type: "string" },
        action: {
          type: "string",
          enum: ["status", "run", "accept", "reopen", "elevate"]
        },
        reason: { type: "string" },
        criteria: { type: "array", items: { type: "string" } },
        approved: { type: "boolean" }
      },
      required: ["project_id", "campaign_id", "action"]
    }
  }
];

function respond(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

async function request(path, options = {}) {
  const response = await fetch(`http://${config.host}:${config.port}${path}`, {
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

function requireLiveProject(args) {
  if (args.project_id !== liveConfig.defaultProjectId) {
    throw new Error(
      `Immutable project_id must be ${liveConfig.defaultProjectId}`
    );
  }
}

async function liveRequest(path, options = {}) {
  const response = await fetch(
    `http://${liveConfig.host}:${liveConfig.port}${path}`,
    {
      ...options,
      headers: {
        "content-type": "application/json",
        ...(options.headers ?? {})
      }
    }
  );
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? `HTTP ${response.status}`);
  return payload;
}

async function callTool(name, args) {
  if (name === "brain.context.prepare") {
    requireLiveProject(args);
    return liveRequest("/api/live/context/prepare", {
      method: "POST",
      body: JSON.stringify(args)
    });
  }
  if (name === "brain.response.complete") {
    requireLiveProject(args);
    return liveRequest("/api/live/responses/complete", {
      method: "POST",
      body: JSON.stringify(args)
    });
  }
  if (name === "brain.campaign") {
    requireLiveProject(args);
    if (args.action === "status") {
      return liveRequest(
        `/api/live/campaigns/${encodeURIComponent(args.campaign_id)}`
      );
    }
    if (args.action === "run") {
      return liveRequest(
        `/api/live/campaigns/${encodeURIComponent(args.campaign_id)}/run`,
        { method: "POST", body: "{}" }
      );
    }
    return liveRequest(
      `/api/live/campaigns/${encodeURIComponent(
        args.campaign_id
      )}/satisfaction`,
      {
        method: "POST",
        body: JSON.stringify({
          decision: args.action,
          reason: args.reason ?? "",
          criteria: args.criteria ?? [],
          approved: args.approved === true
        })
      }
    );
  }
  if (name === "brain.search") {
    return request(
      `/api/search?project_id=${encodeURIComponent(args.project_id)}&q=${encodeURIComponent(args.query)}&shared=${args.include_shared !== false}`
    );
  }
  if (name === "brain.context") {
    const [runs, tasks, search] = await Promise.all([
      request(`/api/runs?project_id=${encodeURIComponent(args.project_id)}`),
      request(`/api/tasks?project_id=${encodeURIComponent(args.project_id)}`),
      args.query
        ? request(
            `/api/search?project_id=${encodeURIComponent(args.project_id)}&q=${encodeURIComponent(args.query)}`
          )
        : Promise.resolve({ hits: [] })
    ]);
    return { ...runs, ...tasks, ...search };
  }
  if (name === "brain.workflow") {
    if (args.action === "list") {
      return request(
        `/api/workflows?project_id=${encodeURIComponent(args.project_id)}`
      );
    }
    if (!args.workflow_id) throw new Error("workflow_id is required");
    return request(
      `/api/workflows/${encodeURIComponent(args.workflow_id)}/${args.action}`,
      { method: "POST", body: "{}" }
    );
  }
  if (name === "brain.usage") {
    return request(
      `/api/usage?project_id=${encodeURIComponent(args.project_id)}`
    );
  }
  if (name === "brain.graph.status") {
    return request(
      `/api/graph-workflows/${encodeURIComponent(args.workflow_id)}`
    );
  }
  if (name === "brain.graph.plan" || name === "brain.graph.execute") {
    return request(
      `/api/graph-workflows/${encodeURIComponent(args.workflow_id)}/plan`,
      { method: "POST", body: "{}" }
    );
  }
  if (name === "brain.graph.cancel") {
    return request(
      `/api/graph-workflows/${encodeURIComponent(args.workflow_id)}/cancel`,
      { method: "POST", body: "{}" }
    );
  }
  if (name === "brain.coordinator") {
    return request(
      `/api/project-coordinators?project_id=${encodeURIComponent(args.project_id)}`
    );
  }
  if (name === "brain.handoff") {
    return request(
      `/api/project-coordinators/${encodeURIComponent(args.project_id)}/handoff`,
      { method: "POST", body: JSON.stringify(args) }
    );
  }
  const routes = {
    "brain.task": "/api/tasks",
    "brain.run": "/api/runs",
    "brain.knowledge": "/api/knowledge",
    "brain.artifact": "/api/artifacts"
  };
  return request(routes[name], {
    method: "POST",
    body: JSON.stringify(args)
  });
}

input.on("line", async (line) => {
  let message;
  try {
    message = JSON.parse(line);
    if (message.method === "initialize") {
      respond({
        id: message.id,
        result: {
          protocolVersion: "2025-03-26",
          capabilities: { tools: {} },
          serverInfo: { name: "sharedbrain", version: "0.2.1" }
        }
      });
      return;
    }
    if (message.method === "tools/list") {
      respond({ id: message.id, result: { tools } });
      return;
    }
    if (message.method === "tools/call") {
      const result = await callTool(
        message.params.name,
        message.params.arguments ?? {}
      );
      respond({
        id: message.id,
        result: {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }]
        }
      });
      return;
    }
    if (message.id !== undefined) {
      respond({
        id: message.id,
        error: { code: -32601, message: "Method not found" }
      });
    }
  } catch (error) {
    respond({
      id: message?.id ?? null,
      error: { code: -32000, message: error.message }
    });
  }
});
