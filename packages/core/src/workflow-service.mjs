import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { createId, nowIso } from "./ids.mjs";
import { parseFrontmatter, updateFrontmatter } from "./yaml.mjs";

const ACTIVE_STATES = new Set([
  "queued",
  "planning",
  "decomposed",
  "running",
  "reviewing",
  "integrating",
  "executing",
  "validating"
]);

function taskTitle(body, fallback) {
  return body.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? fallback;
}

function contentHash(content) {
  return createHash("sha256").update(content).digest("hex");
}

export class WorkflowService {
  constructor(config, store, queue, events, dashboard, gitScheduler) {
    this.config = config;
    this.store = store;
    this.queue = queue;
    this.events = events;
    this.dashboard = dashboard;
    this.gitScheduler = gitScheduler;
  }

  async triggerTask(filePath) {
    const absolute = path.resolve(filePath);
    const relative = path.relative(this.config.projectsPath, absolute);
    const segments = relative.split(path.sep);
    if (
      segments.length < 3 ||
      segments[1] !== "tasks" ||
      path.extname(absolute).toLowerCase() !== ".md"
    ) {
      return null;
    }
    const projectId = segments[0];
    if (!this.config.automationPilotProjects.has(projectId)) return null;
    const markdown = await fs.readFile(absolute, "utf8");
    const { attributes, body } = parseFrontmatter(markdown);
    const cooperative = attributes.automation === "cooperative";
    const executableType = ["task", "workstream"].includes(attributes.type);
    if (cooperative) {
      const policies = await this.store.list(
        "automation_policies",
        (row) => row.project_id === projectId
      );
      if (
        policies[0]?.enabled !== true ||
        policies[0]?.graph_enabled !== true
      ) {
        return null;
      }
    }
    if (
      executableType &&
      cooperative &&
      ["draft", "review"].includes(attributes.status)
    ) {
      return this.queue.enqueue({
        project_id: projectId,
        type: "graph.task.evaluate",
        payload: { task_path: absolute },
        idempotency_key: `graph-evaluate:${projectId}:${relative.toLowerCase()}:${contentHash(markdown)}`,
        priority: 70,
        max_attempts: 2
      });
    }
    if (
      !executableType ||
      attributes.status !== "ready" ||
      !["auto", "cooperative"].includes(attributes.automation)
    ) {
      return null;
    }
    if (attributes.project_id && attributes.project_id !== projectId) {
      throw new Error(
        `Task project_id ${attributes.project_id} does not match ${projectId}`
      );
    }
    const sourceHash = contentHash(markdown);
    const idempotencyKey = `${projectId}:${relative.toLowerCase()}:${sourceHash}`;
    const existing = await this.store.list(
      "workflows",
      (workflow) => workflow.idempotency_key === idempotencyKey
    );
    if (existing[0]) return existing[0];
    const requestedMaxCost = Number(
      attributes.max_cost_usd ??
        this.config.defaultAutomationRunBudgetUsd
    );
    if (!Number.isFinite(requestedMaxCost) || requestedMaxCost <= 0) {
      throw new Error("Task max_cost_usd must be a positive number");
    }
    if (
      cooperative &&
      (!String(attributes.objective ?? "").trim() ||
        !Array.isArray(attributes.acceptance_criteria) ||
        attributes.acceptance_criteria.length === 0)
    ) {
      return this.queue.enqueue({
        project_id: projectId,
        type: "graph.task.evaluate",
        payload: { task_path: absolute },
        idempotency_key: `graph-evaluate:${projectId}:${relative.toLowerCase()}:${sourceHash}`,
        priority: 70,
        max_attempts: 2
      });
    }

    const task = await this.store.upsert(
      "tasks",
      (row) =>
        row.project_id === projectId &&
        row.source_path?.toLowerCase() === absolute.toLowerCase(),
      {
        project_id: projectId,
        title: taskTitle(body, path.basename(absolute, ".md")),
        description: body.slice(0, 8000),
        status: "queued",
        priority: attributes.priority ?? "normal",
        assigned_agent: attributes.pipeline === "delivery" ? "codex" : "deepseek",
        source_path: absolute,
        source_hash: sourceHash,
        automation: cooperative ? "cooperative" : "auto",
        objective: attributes.objective ?? "",
        acceptance_criteria: attributes.acceptance_criteria ?? [],
        depends_on: attributes.depends_on ?? [],
        capabilities: attributes.capabilities ?? [],
        historical: attributes.historical === true
      },
      "task"
    );
    const workflow = await this.store.create(
      "workflows",
      {
        project_id: projectId,
        task_id: task.id,
        task_path: absolute,
        source_hash: sourceHash,
        idempotency_key: idempotencyKey,
        title: task.title,
        status: "queued",
        pipeline: attributes.pipeline ?? null,
        depth: attributes.depth ?? "normal",
        priority: attributes.priority ?? "normal",
        max_cost_usd: Math.min(
          requestedMaxCost,
          this.config.defaultAutomationRunBudgetUsd
        ),
        mode: cooperative ? "cooperative" : "single",
        coordinator: attributes.coordinator ?? (cooperative ? "project" : null),
        historical: attributes.historical === true,
        automatic: true,
        created_by: "vault-watcher"
      },
      "wfl"
    );
    await fs.writeFile(
      absolute,
      updateFrontmatter(markdown, {
        project_id: projectId,
        type: "task",
        status: "queued",
        automation: cooperative ? "cooperative" : "auto",
        pipeline: workflow.pipeline ?? "",
        depth: workflow.depth,
        priority: workflow.priority,
        max_cost_usd: workflow.max_cost_usd,
        workflow_id: workflow.id,
        queued_at: nowIso()
      }),
      "utf8"
    );
    await this.store.update("tasks", task.id, { workflow_id: workflow.id });
    const job = await this.queue.enqueue({
      project_id: projectId,
      type: cooperative ? "graph.workflow.plan" : "workflow.execute",
      payload: { workflow_id: workflow.id },
      idempotency_key: `${cooperative ? "graph-plan" : "workflow"}:${workflow.id}`,
      priority: cooperative ? 100 : 90,
      max_attempts: 1
    });
    await this.events.publish("automation.triggered", {
      project_id: projectId,
      workflow,
      job
    });
    await this.events.publish("workflow.state_changed", {
      project_id: projectId,
      workflow_id: workflow.id,
      status: "queued"
    });
    this.gitScheduler.schedule(projectId);
    await this.dashboard.write();
    return workflow;
  }

  async updateState(workflowId, status, patch = {}) {
    const workflow = await this.store.update("workflows", workflowId, {
      status,
      ...patch,
      [`${status}_at`]: nowIso()
    });
    if (workflow.task_id) {
      await this.store.update("tasks", workflow.task_id, {
        status,
        workflow_id: workflow.id
      });
    }
    await this.#updateTaskNote(workflow, status, patch);
    await this.events.publish("workflow.state_changed", {
      project_id: workflow.project_id,
      workflow_id: workflow.id,
      status,
      ...patch
    });
    if (status === "delivered") {
      await this.events.publish("delivery.completed", {
        project_id: workflow.project_id,
        workflow_id: workflow.id,
        ...patch
      });
    }
    this.gitScheduler.schedule(workflow.project_id);
    await this.dashboard.write();
    return workflow;
  }

  async #updateTaskNote(workflow, status, patch) {
    if (!workflow.task_path) return;
    let markdown;
    try {
      markdown = await fs.readFile(workflow.task_path, "utf8");
    } catch {
      return;
    }
    const frontmatterPatch = {
      status,
      workflow_id: workflow.id,
      cost_usd: patch.cost_usd ?? workflow.cost_usd ?? 0,
      updated_at: nowIso()
    };
    for (const key of ["run_id", "branch", "pull_request_url", "error"]) {
      if (patch[key] !== undefined) frontmatterPatch[key] = patch[key];
    }
    await fs.writeFile(
      workflow.task_path,
      updateFrontmatter(markdown, frontmatterPatch),
      "utf8"
    );
  }

  async cancel(workflowId, userId) {
    const workflow = await this.store.get("workflows", workflowId);
    if (!workflow) throw Object.assign(new Error("Workflow not found"), { status: 404 });
    if (!ACTIVE_STATES.has(workflow.status)) return workflow;
    return this.updateState(workflowId, "cancelled", {
      cancelled_by: userId
    });
  }

  async retry(workflowId, userId) {
    const workflow = await this.store.get("workflows", workflowId);
    if (!workflow) throw Object.assign(new Error("Workflow not found"), { status: 404 });
    if (!["failed", "blocked", "cancelled"].includes(workflow.status)) {
      throw Object.assign(new Error("Workflow is not retryable"), { status: 409 });
    }
    const {
      id: _id,
      created_at: _createdAt,
      updated_at: _updatedAt,
      ...retryInput
    } = workflow;
    const retry = await this.store.create(
      "workflows",
      {
        ...retryInput,
        status: "queued",
        retry_of: workflow.id,
        idempotency_key: `${workflow.idempotency_key}:retry:${Date.now()}`,
        created_by: userId,
        error: null
      },
      "wfl"
    );
    await this.queue.enqueue({
      project_id: retry.project_id,
      type:
        retry.mode === "cooperative"
          ? "graph.workflow.plan"
          : "workflow.execute",
      payload: { workflow_id: retry.id },
      idempotency_key: `${retry.mode === "cooperative" ? "graph-plan" : "workflow"}:${retry.id}`,
      priority: retry.mode === "cooperative" ? 100 : 90,
      max_attempts: 1
    });
    await this.events.publish("automation.triggered", {
      project_id: retry.project_id,
      workflow: retry,
      retry_of: workflow.id
    });
    return this.updateState(retry.id, "queued", {
      retry_of: workflow.id,
      retried_by: userId
    });
  }
}
