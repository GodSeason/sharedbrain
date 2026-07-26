import fs from "node:fs/promises";
import path from "node:path";
import { GitDelivery } from "./delivery.mjs";
import { nowIso } from "./ids.mjs";
import {
  parseFrontmatter,
  toFrontmatter,
  updateFrontmatter
} from "./yaml.mjs";

const TERMINAL_COMMANDS = Object.freeze({
  codex: 'codex "$AGENT_PROMPT"',
  opencode: 'opencode --prompt "$AGENT_PROMPT"'
});

const FINAL_NODE_STATES = new Set([
  "delivered",
  "blocked",
  "failed",
  "cancelled"
]);

function extractJson(text) {
  const fenced = String(text).match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
  const candidate = fenced ?? String(text);
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Planner returned no JSON object");
  return JSON.parse(candidate.slice(start, end + 1));
}

function slug(value) {
  return String(value)
    .normalize("NFKD")
    .replace(/[^\x00-\x7F]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "task";
}

function toWslPath(value) {
  if (process.platform !== "win32") return value;
  const match = String(value).match(/^([A-Za-z]):[\\/](.*)$/);
  if (!match) return String(value).replaceAll("\\", "/");
  return `/mnt/${match[1].toLowerCase()}/${match[2].replaceAll("\\", "/")}`;
}

export function validatePlan(raw, config) {
  if (!raw || !Array.isArray(raw.nodes) || raw.nodes.length === 0) {
    throw new Error("Planner must return a non-empty nodes array");
  }
  if (raw.nodes.length > config.graphMaxAgents) {
    throw new Error(`Planner exceeded ${config.graphMaxAgents} nodes`);
  }
  const keys = new Set();
  let writers = 0;
  const nodes = raw.nodes.map((node, index) => {
    const key = String(node.key ?? `node-${index + 1}`);
    if (keys.has(key)) throw new Error(`Duplicate DAG node key: ${key}`);
    keys.add(key);
    const kind = ["research", "organize", "delivery", "review", "integrate"].includes(
      node.kind
    )
      ? node.kind
      : "research";
    const capabilities = Array.isArray(node.capabilities)
      ? node.capabilities.map(String)
      : kind === "delivery"
        ? ["code", "tests"]
        : [kind];
    if (capabilities.some((item) => ["code", "write", "integrate"].includes(item))) {
      writers += 1;
    }
    return {
      key,
      sequence: index + 1,
      title: String(node.title ?? key),
      kind,
      agent: String(
        node.agent ?? (kind === "delivery" || kind === "integrate" ? "codex" : "deepseek")
      ).toLowerCase(),
      model: String(
        node.model ??
          (kind === "delivery" || kind === "integrate"
            ? "brain-code"
            : kind === "research"
              ? "brain-deep"
              : "brain-fast")
      ),
      objective: String(node.objective ?? node.title ?? key),
      acceptance_criteria: Array.isArray(node.acceptance_criteria)
        ? node.acceptance_criteria.map(String)
        : [`Deliver a verifiable result for ${node.title ?? key}`],
      capabilities,
      depends_on: Array.isArray(node.depends_on)
        ? node.depends_on.map(String)
        : [],
      depth: Math.min(
        config.graphMaxDepth,
        Math.max(0, Number(node.depth ?? 0))
      )
    };
  });
  if (writers > 1) {
    throw new Error("Pilot DAG permits at most one write-capable node");
  }
  for (const node of nodes) {
    for (const dependency of node.depends_on) {
      if (!keys.has(dependency)) {
        throw new Error(`Unknown dependency ${dependency} for ${node.key}`);
      }
      if (dependency === node.key) {
        throw new Error(`DAG node ${node.key} cannot depend on itself`);
      }
    }
  }
  const visiting = new Set();
  const visited = new Set();
  const byKey = new Map(nodes.map((node) => [node.key, node]));
  if (!nodes.some((node) => node.kind === "review")) {
    throw new Error("Planner must include a final review node");
  }
  const depths = new Map();
  function dependencyDepth(key) {
    if (depths.has(key)) return depths.get(key);
    const node = byKey.get(key);
    const depth = node.depends_on.length
      ? 1 + Math.max(...node.depends_on.map(dependencyDepth))
      : 0;
    depths.set(key, depth);
    return depth;
  }
  function visit(key) {
    if (visited.has(key)) return;
    if (visiting.has(key)) throw new Error("Planner returned a cyclic DAG");
    visiting.add(key);
    for (const dependency of byKey.get(key).depends_on) visit(dependency);
    visiting.delete(key);
    visited.add(key);
  }
  for (const node of nodes) visit(node.key);
  for (const node of nodes) {
    const actualDepth = dependencyDepth(node.key);
    if (actualDepth > config.graphMaxDepth) {
      throw new Error(`Planner exceeded DAG depth ${config.graphMaxDepth}`);
    }
    node.depth = actualDepth;
  }
  return nodes;
}

export class GraphOrchestrator {
  constructor(services) {
    this.services = services;
    this.delivery = new GitDelivery(services.config, services.store);
  }

  async #createRun(workflow, node, prompt) {
    const run = await this.services.store.create(
      "runs",
      {
        project_id: workflow.project_id,
        task_id: workflow.task_id,
        workflow_id: workflow.id,
        graph_node_id: node?.id ?? null,
        status: "running",
        agent: node?.agent ?? "deepseek-planner",
        model: node?.model ?? "brain-fast",
        prompt,
        classification: "internal",
        automatic: true,
        historical: workflow.historical === true,
        executor_identity:
          workflow.executor_identity ?? "graph-orchestrator",
        started_at: nowIso()
      },
      "run"
    );
    const turn = await this.services.store.create(
      "turns",
      {
        project_id: workflow.project_id,
        run_id: run.id,
        sequence: 1,
        role: "user",
        content: prompt,
        status: "completed",
        classification: "internal",
        executor_identity: "graph-orchestrator"
      },
      "turn"
    );
    const archivePath = await this.services.archive.writeTurn({
      projectId: workflow.project_id,
      run,
      turn
    });
    await this.services.store.update("turns", turn.id, {
      archive_path: archivePath
    });
    return run;
  }

  async #completeRun(run, content, usage, sources = []) {
    const turn = await this.services.store.create(
      "turns",
      {
        project_id: run.project_id,
        run_id: run.id,
        sequence: 2,
        role: "agent",
        agent: run.agent,
        model: run.model,
        content,
        sources,
        status: "completed",
        classification: "internal",
        usage
      },
      "turn"
    );
    const archivePath = await this.services.archive.writeTurn({
      projectId: run.project_id,
      run,
      turn
    });
    await this.services.store.update("turns", turn.id, {
      archive_path: archivePath
    });
    await this.services.store.update("runs", run.id, {
      status: "completed",
      completed_at: nowIso(),
      result_turn_id: turn.id
    });
    return { turn, archivePath };
  }

  async #modelCall(workflow, node, {
    model,
    prompt,
    capability,
    reserveUsd
  }) {
    await this.services.policy.assertExecutionAllowed({
      projectId: workflow.project_id,
      workflowId: workflow.id,
      agent: node?.agent ?? "deepseek",
      model
    });
    const registered = await this.services.modelRegistry.resolve(model, {
      projectId: workflow.project_id,
      capability
    });
    const run = await this.#createRun(workflow, node, prompt);
    let reservation;
    try {
      reservation = await this.services.ledger.reserve({
        projectId: workflow.project_id,
        workflowId: workflow.id,
        runId: run.id,
        model,
        amountUsd: reserveUsd,
        maxRunUsd: workflow.max_cost_usd
      });
      const response = await this.services.models.complete({
        model,
        projectId: workflow.project_id,
        capability,
        messages: [
          {
            role: "system",
            content:
              "You are a SharedBrain cooperative agent. Use only supplied project context. Return visible conclusions, sources and limitations. Never expose hidden reasoning."
          },
          { role: "user", content: prompt }
        ],
        maxTokens: capability === "plan" ? 5000 : 8000,
        temperature: 0,
        userId: `${workflow.project_id}-${capability}`
      });
      await this.services.ledger.settle(reservation.id, {
        provider: registered.provider,
        model,
        upstream_model: response.upstream_model,
        ...response.usage
      });
      await this.#completeRun(run, response.content, response.usage);
      return { ...response, run };
    } catch (error) {
      if (reservation) {
        await this.services.ledger.release(reservation.id, error.message);
      }
      await this.services.store.update("runs", run.id, {
        status: "failed",
        failed_at: nowIso(),
        error: error.message
      });
      throw error;
    }
  }

  async #writeExecutionNote(workflow, node) {
    const directory = path.join(
      this.services.config.projectsPath,
      workflow.project_id,
      "tasks",
      "executions",
      workflow.id
    );
    await fs.mkdir(directory, { recursive: true });
    const filename = `${String(node.sequence).padStart(2, "0")}-${slug(node.title)}.md`;
    const absolute = path.join(directory, filename);
    const parentLines = node.depends_on
      .map((key) => {
        const dependency = node.plan_nodes.find((item) => item.key === key);
        return dependency
          ? `- parent [[${String(dependency.sequence).padStart(2, "0")}-${slug(dependency.title)}|depends on]]`
          : "";
      })
      .filter(Boolean);
    const markdown = `${toFrontmatter({
      project_id: workflow.project_id,
      type: "agent-execution",
      status: node.status,
      workflow_id: workflow.id,
      graph_node_id: node.id,
      agent: node.agent,
      model: node.model,
      capabilities: node.capabilities,
      depends_on: node.depends_on,
      max_cost_usd: node.max_cost_usd
    })}# ${node.title}

${node.objective}

## Acceptance Criteria

${node.acceptance_criteria.map((item) => `- ${item}`).join("\n")}

${parentLines.join("\n")}
`;
    await fs.writeFile(absolute, markdown, "utf8");
    const nodeId = path
      .relative(this.services.config.voicetreeProjectPath, absolute)
      .replaceAll("\\", "/");
    return { absolute, nodeId };
  }

  async evaluateTask(taskPath, { historical = false } = {}) {
    const absolute = path.resolve(taskPath);
    const relative = path.relative(
      this.services.config.projectsPath,
      absolute
    );
    const [projectId, section] = relative.split(path.sep);
    if (
      section !== "tasks" ||
      !this.services.config.automationPilotProjects.has(projectId)
    ) {
      return null;
    }
    const markdown = await fs.readFile(absolute, "utf8");
    const { attributes, body } = parseFrontmatter(markdown);
    if (attributes.type && !["task", "workstream"].includes(attributes.type)) {
      return null;
    }
    if (historical) {
      const project = await this.services.store.get("projects", projectId);
      const today = nowIso().slice(0, 10);
      const classifiedToday = await this.services.store.list(
        "runs",
        (run) =>
          run.project_id === projectId &&
          run.historical === true &&
          run.executor_identity === "graph-backlog-classifier" &&
          String(run.created_at ?? "").startsWith(today)
      );
      const backlogLimit =
        Number(project?.budget_per_day_usd ?? 15) *
        this.services.config.graphBacklogBudgetRatio;
      if ((classifiedToday.length + 1) * 0.05 > backlogLimit) {
        await this.services.events.publish("budget.blocked", {
          project_id: projectId,
          model: "brain-fast",
          reason: "Historical backlog reached its daily budget envelope"
        });
        return {
          promoted: false,
          blocked: true,
          reason: "Historical backlog daily envelope reached"
        };
      }
    }
    const syntheticWorkflow = {
      id: null,
      project_id: projectId,
      task_id: null,
      max_cost_usd: 0.1,
      title: path.basename(absolute, ".md"),
      historical,
      executor_identity: historical
        ? "graph-backlog-classifier"
        : "graph-task-classifier"
    };
    const evaluation = await this.#modelCall(syntheticWorkflow, null, {
      model: "brain-fast",
      capability: "classify",
      reserveUsd: 0.05,
      prompt: `Evaluate whether this note is an executable project task.

Return JSON only:
{
  "executable": true,
  "confidence": 0.0,
  "sensitive": false,
  "reason": "short reason",
  "objective": "specific objective",
  "acceptance_criteria": ["verifiable criterion"],
  "capabilities": ["research|organize|code|tests|review"],
  "pipeline": "research|organize|delivery"
}

Sensitive means production, secrets, authentication, permissions, payments,
security, destructive migration or data deletion.

PROJECT_ID: ${projectId}
NOTE:
${body.slice(0, 12000)}`
    });
    const parsed = extractJson(evaluation.content);
    const confidence = Math.max(
      0,
      Math.min(1, Number(parsed.confidence ?? 0))
    );
    const acceptance = Array.isArray(parsed.acceptance_criteria)
      ? parsed.acceptance_criteria.map(String).filter(Boolean)
      : [];
    const executable =
      parsed.executable === true &&
      String(parsed.objective ?? "").trim() &&
      acceptance.length > 0;
    const sensitive = parsed.sensitive === true;
    const promoted = executable && confidence >= 0.9 && !sensitive;
    const next = updateFrontmatter(markdown, {
      project_id: projectId,
      type: attributes.type ?? "task",
      status: promoted ? "ready" : "review",
      automation: promoted ? "cooperative" : "review",
      objective: String(parsed.objective ?? attributes.objective ?? ""),
      acceptance_criteria: acceptance,
      capabilities: Array.isArray(parsed.capabilities)
        ? parsed.capabilities.map(String)
        : [],
      pipeline: parsed.pipeline ?? attributes.pipeline ?? "",
      confidence,
      sensitive,
      inference_reason: String(parsed.reason ?? ""),
      evaluated_at: nowIso(),
      evaluation_run_id: evaluation.run.id,
      max_cost_usd: Math.min(
        Number(attributes.max_cost_usd ?? 5),
        this.services.config.defaultAutomationRunBudgetUsd
      ),
      coordinator: "project"
    });
    await fs.writeFile(absolute, next, "utf8");
    await this.services.events.publish(
      promoted ? "graph.task_promoted" : "graph.task_reviewed",
      {
        project_id: projectId,
        task_path: absolute,
        confidence,
        sensitive,
        reason: parsed.reason ?? ""
      }
    );
    if (promoted) {
      return this.services.workflows.triggerTask(absolute);
    }
    return { promoted: false, confidence, sensitive };
  }

  async enqueueBacklog(projectId) {
    if (!this.services.config.automationPilotProjects.has(projectId)) {
      throw new Error(`Project ${projectId} is outside the graph pilot`);
    }
    const root = path.join(
      this.services.config.projectsPath,
      projectId,
      "tasks"
    );
    const files = [];
    async function walk(directory) {
      let entries = [];
      try {
        entries = await fs.readdir(directory, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const target = path.join(directory, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== "executions") await walk(target);
        } else if (entry.isFile() && entry.name.endsWith(".md")) {
          files.push(target);
        }
      }
    }
    await walk(root);
    const project = await this.services.store.get("projects", projectId);
    const today = nowIso().slice(0, 10);
    const [classifiedToday, pending] = await Promise.all([
      this.services.store.list(
        "runs",
        (run) =>
          run.project_id === projectId &&
          run.historical === true &&
          run.executor_identity === "graph-backlog-classifier" &&
          String(run.created_at ?? "").startsWith(today)
      ),
      this.services.store.list(
        "jobs",
        (job) =>
          job.project_id === projectId &&
          job.type === "graph.task.evaluate" &&
          job.payload?.historical === true &&
          ["queued", "leased"].includes(job.status)
      )
    ]);
    const backlogLimit =
      Number(project?.budget_per_day_usd ?? 15) *
      this.services.config.graphBacklogBudgetRatio;
    const dailySlots = Math.max(
      0,
      Math.floor(backlogLimit / 0.05) -
        classifiedToday.length -
        pending.length
    );
    let queued = 0;
    for (const file of files) {
      if (queued >= dailySlots) break;
      const markdown = await fs.readFile(file, "utf8");
      const { attributes } = parseFrontmatter(markdown);
      if (
        ["queued", "planning", "decomposed", "running", "delivered"].includes(
          attributes.status
        )
      ) {
        continue;
      }
      const relative = path.relative(root, file).toLowerCase();
      await this.services.queue.enqueue({
        project_id: projectId,
        type: "graph.task.evaluate",
        payload: { task_path: file, historical: true },
        idempotency_key: `graph-backlog:${projectId}:${relative}:${attributes.evaluation_run_id ?? "new"}`,
        priority: 10,
        max_attempts: 2,
        available_at: new Date(Date.now() + queued * 2000).toISOString()
      });
      queued += 1;
    }
    return {
      project_id: projectId,
      queued,
      total: files.length,
      daily_slots: dailySlots,
      backlog_budget_usd: backlogLimit
    };
  }

  async plan(workflowId) {
    let workflow = await this.services.store.get("workflows", workflowId);
    if (!workflow) throw new Error(`Workflow not found: ${workflowId}`);
    const existing = await this.services.store.list(
      "graph_nodes",
      (node) => node.workflow_id === workflowId
    );
    if (existing.length) return { workflow, nodes: existing };
    await this.services.workflows.updateState(workflow.id, "planning");
    const taskText = await fs.readFile(workflow.task_path, "utf8");
    const context = await this.services.search.search({
      projectId: workflow.project_id,
      query: taskText,
      includeShared: true,
      limit: 10
    });
    const contextBlock = context
      .map((hit) => `SOURCE: ${hit.path}\n${hit.excerpt}`)
      .join("\n\n");
    const planned = await this.#modelCall(workflow, null, {
      model: "brain-fast",
      capability: "plan",
      reserveUsd: Math.min(0.5, workflow.max_cost_usd),
      prompt: `Create a bounded cooperative DAG for this task.

Return JSON only:
{
  "nodes": [{
    "key": "short-id",
    "title": "visible title",
    "kind": "research|organize|delivery|review",
    "agent": "deepseek|codex|opencode",
    "model": "brain-fast|brain-deep|brain-code",
    "objective": "specific outcome",
    "acceptance_criteria": ["verifiable criterion"],
    "capabilities": ["research|organize|code|tests|review"],
    "depends_on": ["node-key"],
    "depth": 0
  }]
}

Rules:
- maximum ${this.services.config.graphMaxAgents} nodes and depth ${this.services.config.graphMaxDepth};
- parallelize independent read-only work;
- include a final review node;
- allow at most one node with code, write or integrate capability;
- use DeepSeek for planning/research/review and Codex or OpenCode for code;
- do not include sensitive production, secret, auth, payment or destructive actions.

PROJECT_ID: ${workflow.project_id}
TASK:
${taskText}

CONTEXT:
${contextBlock}`
    });
    const planNodes = validatePlan(
      extractJson(planned.content),
      this.services.config
    );
    const created = [];
    for (const planNode of planNodes) {
      const row = await this.services.store.create(
        "graph_nodes",
        {
          project_id: workflow.project_id,
          workflow_id: workflow.id,
          task_id: workflow.task_id,
          ...planNode,
          status: planNode.depends_on.length ? "waiting_dependencies" : "queued",
          max_cost_usd:
            Math.max(0.05, workflow.max_cost_usd - 0.5) / planNodes.length,
          attempts: 0,
          planner_run_id: planned.run.id
        },
        "gnd"
      );
      created.push(row);
    }
    for (const node of created) {
      for (const dependencyKey of node.depends_on) {
        const dependency = created.find((item) => item.key === dependencyKey);
        await this.services.store.create(
          "graph_edges",
          {
            project_id: workflow.project_id,
            workflow_id: workflow.id,
            from_node_id: dependency.id,
            to_node_id: node.id,
            kind: "depends_on"
          },
          "ged"
        );
      }
    }
    for (const node of created) {
      const note = await this.#writeExecutionNote(workflow, {
        ...node,
        plan_nodes: created
      });
      await this.services.store.update("graph_nodes", node.id, {
        note_path: note.absolute,
        voicetree_node_id: note.nodeId
      });
    }
    workflow = await this.services.workflows.updateState(
      workflow.id,
      "decomposed",
      { planner_run_id: planned.run.id, graph_node_count: created.length }
    );
    await this.services.events.publish("graph.plan_created", {
      project_id: workflow.project_id,
      workflow_id: workflow.id,
      nodes: created.map((node) => ({
        id: node.id,
        key: node.key,
        title: node.title,
        depends_on: node.depends_on
      }))
    });
    await this.#enqueueReady(workflow.id);
    return {
      workflow,
      nodes: await this.services.store.list(
        "graph_nodes",
        (node) => node.workflow_id === workflow.id
      )
    };
  }

  async #enqueueReady(workflowId) {
    const nodes = await this.services.store.list(
      "graph_nodes",
      (node) => node.workflow_id === workflowId
    );
    const byKey = new Map(nodes.map((node) => [node.key, node]));
    for (const node of nodes) {
      if (!["queued", "waiting_dependencies"].includes(node.status)) continue;
      const ready = node.depends_on.every(
        (key) => byKey.get(key)?.status === "delivered"
      );
      if (!ready) continue;
      if (node.status !== "queued") {
        await this.services.store.update("graph_nodes", node.id, {
          status: "queued"
        });
      }
      await this.services.queue.enqueue({
        project_id: node.project_id,
        type: "graph.node.execute",
        payload: { graph_node_id: node.id },
        idempotency_key: `graph-node:${node.id}`,
        priority: 90,
        max_attempts: 2
      });
    }
  }

  async #updateExecutionNote(node, patch, result = "") {
    if (!node.note_path) return;
    let current = "";
    try {
      current = await fs.readFile(node.note_path, "utf8");
    } catch {
      return;
    }
    const marker = "\n## Execution Result\n";
    const base = current.includes(marker) ? current.split(marker)[0] : current;
    const next = base
      .replace(/^status: .+$/m, `status: ${patch.status ?? node.status}`)
      .replace(
        /^terminal_id:.*$/m,
        `terminal_id: ${patch.terminal_id ?? node.terminal_id ?? ""}`
      );
    await fs.writeFile(
      node.note_path,
      `${next}${marker}\n${result || patch.error || "Pending."}\n`,
      "utf8"
    );
  }

  async #executeModelNode(workflow, node, dependencyResults) {
    const context = await this.services.search.search({
      projectId: node.project_id,
      query: `${node.objective}\n${dependencyResults}`,
      includeShared: true,
      limit: 8
    });
    const result = await this.#modelCall(workflow, node, {
      model: node.model,
      capability: node.kind === "review" ? "review" : node.kind,
      reserveUsd: Math.max(0.05, Math.min(node.max_cost_usd, 1)),
      prompt: `PROJECT_ID: ${node.project_id}
WORKFLOW: ${workflow.title}
NODE: ${node.title}
OBJECTIVE: ${node.objective}
ACCEPTANCE CRITERIA:
${node.acceptance_criteria.map((item) => `- ${item}`).join("\n")}

DEPENDENCY RESULTS:
${dependencyResults || "None."}

PROJECT CONTEXT:
${context.map((hit) => `SOURCE: ${hit.path}\n${hit.excerpt}`).join("\n\n")}

Produce a concise result with confirmed, inferred and proposed facts, sources, limitations and whether each acceptance criterion passed.`
    });
    return {
      result: result.content,
      run_id: result.run.id,
      sources: context.map((hit) => hit.path)
    };
  }

  async #executeTerminalNode(workflow, node) {
    const agentCommand = TERMINAL_COMMANDS[node.agent];
    if (!agentCommand) {
      throw Object.assign(
        new Error(
          `Automatic terminal agent ${node.agent} is unavailable or uses an unsafe command`
        ),
        { blocked: true }
      );
    }
    const project = await this.services.store.get("projects", node.project_id);
    if (node.agent === "codex" && !process.env.OPENAI_API_KEY) {
      throw Object.assign(
        new Error(
          "OPENAI_API_KEY is required for measured autonomous Codex terminals"
        ),
        { blocked: true }
      );
    }
    const registered = await this.services.modelRegistry.resolve(node.model, {
      projectId: node.project_id,
      capability: node.capabilities.includes("code") ? "code" : "integrate"
    });
    const run = await this.#createRun(
      workflow,
      node,
      `${node.objective}\n\n${node.acceptance_criteria.join("\n")}`
    );
    let reservation;
    const delivery = await this.delivery.prepare(
      {
        ...workflow,
        id: `${workflow.id}-${node.id}`,
        task_id: node.id,
        title: node.title
      },
      project
    );
    try {
      reservation = await this.services.ledger.reserve({
        projectId: node.project_id,
        workflowId: workflow.id,
        runId: run.id,
        model: node.model,
        amountUsd: Math.max(0.05, Number(node.max_cost_usd)),
        maxRunUsd: workflow.max_cost_usd
      });
      const spawned = await this.services.voicetree.spawn({
      taskNodeId: node.voicetree_node_id,
      agentCommand,
      spawnDirectory: delivery.worktreeRoot,
      depthBudget: node.depth,
      headless: false,
      envOverrides: {
        SHAREDBRAIN_PROJECT_ID: node.project_id,
        SHAREDBRAIN_WORKFLOW_ID: workflow.id,
        CODEX_HOME: toWslPath(
          path.join(this.services.config.root, ".sharedbrain", "codex")
        ),
        LITELLM_API_KEY: this.services.config.liteLlmApiKey
      }
    });
    const terminal = await this.services.store.create(
      "agent_terminals",
      {
        project_id: node.project_id,
        workflow_id: workflow.id,
        graph_node_id: node.id,
        terminal_id: spawned.terminalId,
        context_node_id: spawned.contextNodeId,
        agent: node.agent,
        status: "running",
        worktree_path: delivery.worktreeRoot,
        branch: delivery.branch,
        started_at: nowIso()
      },
      "trm"
    );
    await this.services.store.update("graph_nodes", node.id, {
      terminal_id: spawned.terminalId,
      branch: delivery.branch
    });
    await this.services.events.publish("agent.spawned", {
      project_id: node.project_id,
      workflow_id: workflow.id,
      graph_node_id: node.id,
      terminal
    });

    const deadline = Date.now() + this.services.config.graphAgentTimeoutMs;
    let observed;
    while (Date.now() < deadline) {
      await new Promise((resolve) =>
        setTimeout(resolve, this.services.config.graphAgentPollMs)
      );
      const listed = await this.services.voicetree.listAgents();
      observed = listed.agents?.find(
        (agent) => agent.terminalId === spawned.terminalId
      );
      if (!observed) continue;
      await this.services.store.update("agent_terminals", terminal.id, {
        status: observed.status,
        exit_code: observed.exitCode,
        last_seen_at: nowIso(),
        new_nodes: observed.newNodes ?? []
      });
      await this.services.events.publish("agent.progress", {
        project_id: node.project_id,
        workflow_id: workflow.id,
        graph_node_id: node.id,
        terminal_id: spawned.terminalId,
        status: observed.status
      });
      if (["idle", "exited"].includes(observed.status)) break;
    }
    if (!observed || !["idle", "exited"].includes(observed.status)) {
      throw new Error(`UniBrain terminal ${spawned.terminalId} timed out`);
    }
    const output = await this.services.voicetree.output(spawned.terminalId);
    let metric;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const metrics = await this.services.voicetree.metrics();
      metric = metrics.sessions?.find(
        (session) => session.sessionId === spawned.terminalId
      );
      if (metric?.tokens && Number.isFinite(Number(metric.costUsd))) break;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    if (!metric?.tokens || !Number.isFinite(Number(metric.costUsd))) {
      throw Object.assign(
        new Error(
          `UniBrain terminal ${spawned.terminalId} produced no measurable telemetry`
        ),
        { blocked: true }
      );
    }
    const usage = {
      input_tokens: Number(metric.tokens.input ?? 0),
      output_tokens: Number(metric.tokens.output ?? 0),
      cost_usd: Number(metric.costUsd)
    };
    await this.services.ledger.settle(reservation.id, {
      provider: registered.provider,
      model: registered.id,
      upstream_model: registered.upstream_model,
      ...usage
    });
    const visibleOutput = String(output.output ?? output).slice(-24000);
    await this.#completeRun(run, visibleOutput, usage);
    const policyRows = await this.services.store.list(
      "automation_policies",
      (row) => row.project_id === node.project_id
    );
    const validation = await this.delivery.validate(
      workflow,
      delivery,
      policyRows[0] ?? { checks: [], auto_merge: true }
    );
    if (validation.approval) {
      throw Object.assign(
        new Error(
          `Human approval required for ${validation.criticalFiles.join(", ")}`
        ),
        { blocked: true, approval_id: validation.approval.id }
      );
    }
    const failed = validation.checks.find((check) => !check.ok);
    if (failed) throw new Error(`Check failed: ${failed.command}`);
    const published = await this.delivery.publish(
      workflow,
      delivery,
      policyRows[0] ?? { auto_merge: true }
    );
    await this.services.store.update("agent_terminals", terminal.id, {
      status: "completed",
      completed_at: nowIso()
    });
    await this.services.events.publish("agent.completed", {
      project_id: node.project_id,
      workflow_id: workflow.id,
      graph_node_id: node.id,
      terminal_id: spawned.terminalId
    });
      return {
        result: visibleOutput,
        run_id: run.id,
        usage,
        branch: delivery.branch,
        pull_request_url: published.pull_request_url,
        checks: validation.checks,
        terminal_id: spawned.terminalId
      };
    } catch (error) {
      if (reservation) {
        await this.services.ledger.release(reservation.id, error.message);
      }
      await this.services.store.update("runs", run.id, {
        status: error.blocked ? "blocked" : "failed",
        failed_at: nowIso(),
        error: error.message
      });
      throw error;
    }
  }

  async executeNode(nodeId) {
    let node = await this.services.store.get("graph_nodes", nodeId);
    if (!node) throw new Error(`Graph node not found: ${nodeId}`);
    if (node.status === "delivered") return node;
    const workflow = await this.services.store.get(
      "workflows",
      node.workflow_id
    );
    if (!workflow) throw new Error(`Workflow not found: ${node.workflow_id}`);
    await this.services.policy.assertExecutionAllowed({
      projectId: node.project_id,
      workflowId: workflow.id,
      agent: node.agent,
      model: node.model
    });
    const allNodes = await this.services.store.list(
      "graph_nodes",
      (item) => item.workflow_id === workflow.id
    );
    const dependencies = node.depends_on.map((key) =>
      allNodes.find((item) => item.key === key)
    );
    if (dependencies.some((dependency) => dependency?.status !== "delivered")) {
      return this.services.store.update("graph_nodes", node.id, {
        status: "waiting_dependencies"
      });
    }
    node = await this.services.store.update("graph_nodes", node.id, {
      status: "running",
      attempts: Number(node.attempts ?? 0) + 1,
      started_at: nowIso()
    });
    await this.#updateExecutionNote(node, { status: "running" });
    await this.services.workflows.updateState(workflow.id, "running", {
      active_graph_node_id: node.id
    });
    try {
      const dependencyResults = dependencies
        .map((dependency) => `## ${dependency.title}\n${dependency.result ?? ""}`)
        .join("\n\n");
      const output =
        node.agent === "deepseek"
          ? await this.#executeModelNode(workflow, node, dependencyResults)
          : await this.#executeTerminalNode(workflow, node);
      node = await this.services.store.update("graph_nodes", node.id, {
        status: "delivered",
        completed_at: nowIso(),
        ...output
      });
      await this.#updateExecutionNote(node, { status: "delivered" }, output.result);
      await this.#enqueueReady(workflow.id);
      await this.#finalizeIfComplete(workflow.id);
      return node;
    } catch (error) {
      if (
        !error.blocked &&
        Number(node.attempts ?? 0) <
          this.services.config.graphMaxRefinementRounds
      ) {
        let refinement = `Retry after failure: ${error.message}`;
        try {
          const recovered = await this.#modelCall(workflow, node, {
            model: "brain-deep",
            capability: "recovery",
            reserveUsd: Math.max(
              0.05,
              Math.min(Number(node.max_cost_usd ?? 0.25), 0.25)
            ),
            prompt: `Refine the execution context for a failed DAG node.

PROJECT: ${node.project_id}
WORKFLOW: ${workflow.title}
NODE: ${node.title}
OBJECTIVE: ${node.objective}
FAILURE: ${error.message}

Return a concise recovery instruction, likely cause, verification steps and
limitations. Do not propose sensitive or destructive actions.`
          });
          refinement = recovered.content;
        } catch (recoveryError) {
          refinement += `\nRecovery model unavailable: ${recoveryError.message}`;
        }
        node = await this.services.store.update("graph_nodes", node.id, {
          status: "queued",
          error: error.message,
          refined_context: refinement,
          refinement_round: Number(node.attempts ?? 0)
        });
        await this.#updateExecutionNote(
          node,
          { status: "queued", error: error.message },
          refinement
        );
        await this.services.workflows.updateState(workflow.id, "reviewing", {
          active_graph_node_id: node.id,
          error: error.message
        });
        await this.services.events.publish("context.refined", {
          project_id: node.project_id,
          workflow_id: workflow.id,
          graph_node_id: node.id,
          round: node.refinement_round
        });
        await this.services.queue.enqueue({
          project_id: node.project_id,
          type: "graph.node.execute",
          payload: { graph_node_id: node.id },
          idempotency_key:
            `graph-node:${node.id}:refinement:${node.refinement_round}`,
          priority: 95,
          max_attempts: 1
        });
        return node;
      }
      const status = error.blocked ? "blocked" : "failed";
      node = await this.services.store.update("graph_nodes", node.id, {
        status,
        error: error.message,
        approval_id: error.approval_id ?? null,
        failed_at: nowIso()
      });
      await this.#updateExecutionNote(node, { status, error: error.message });
      await this.services.workflows.updateState(workflow.id, status, {
        active_graph_node_id: node.id,
        error: error.message
      });
      throw error;
    }
  }

  async #finalizeIfComplete(workflowId) {
    const workflow = await this.services.store.get("workflows", workflowId);
    const nodes = await this.services.store.list(
      "graph_nodes",
      (node) => node.workflow_id === workflowId
    );
    if (!nodes.length || nodes.some((node) => !FINAL_NODE_STATES.has(node.status))) {
      return null;
    }
    if (nodes.some((node) => node.status !== "delivered")) return null;
    const summary = nodes
      .map(
        (node) =>
          `## ${node.title}\nAgent: ${node.agent}\n${node.result ?? ""}`
      )
      .join("\n\n");
    const cost = await this.services.ledger.workflowCost(workflowId);
    const delivered = await this.services.workflows.updateState(
      workflowId,
      "delivered",
      {
        cost_usd: cost,
        graph_node_count: nodes.length
      }
    );
    const task = workflow.task_id
      ? await this.services.store.get("tasks", workflow.task_id)
      : null;
    const sourceTurn = task?.source_turn_id
      ? await this.services.store.get("turns", task.source_turn_id)
      : null;
    const captureSession = sourceTurn?.capture_session_id
      ? await this.services.store.get(
          "capture_sessions",
          sourceTurn.capture_session_id
        )
      : null;
    await this.services.coordinators.enqueue({
      projectId: workflow.project_id,
      workflowId,
      originCaptureSessionId: captureSession?.id ?? null,
      originSource: captureSession?.source ?? null,
      originExternalSessionId:
        captureSession?.external_session_id ?? null,
      summary,
      sources: nodes.flatMap((node) => node.sources ?? [])
    });
    await this.services.events.publish("workflow.delivered", {
      project_id: workflow.project_id,
      workflow_id: workflowId,
      graph_node_count: nodes.length,
      cost_usd: cost
    });
    return delivered;
  }

  async status(workflowId) {
    const workflow = await this.services.store.get("workflows", workflowId);
    if (!workflow) return null;
    const [nodes, edges, terminals, handoffs] = await Promise.all([
      this.services.store.list(
        "graph_nodes",
        (row) => row.workflow_id === workflowId
      ),
      this.services.store.list(
        "graph_edges",
        (row) => row.workflow_id === workflowId
      ),
      this.services.store.list(
        "agent_terminals",
        (row) => row.workflow_id === workflowId
      ),
      this.services.store.list(
        "handoffs",
        (row) => row.workflow_id === workflowId
      )
    ]);
    return { workflow, nodes, edges, terminals, handoffs };
  }
}
