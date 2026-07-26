import fs from "node:fs/promises";
import path from "node:path";
import { createId, nowIso } from "./ids.mjs";
import { calculateCost, priceForModel } from "./pricing.mjs";
import { GitDelivery } from "./delivery.mjs";

function collectAgentText(events) {
  const deltas = [];
  let final = "";
  for (const event of events) {
    if (event.method === "item/agentMessage/delta") {
      deltas.push(event.params?.delta ?? "");
    }
    if (
      event.method === "item/completed" &&
      ["agentMessage", "agent_message"].includes(event.params?.item?.type)
    ) {
      final =
        event.params.item.text ??
        event.params.item.content?.map?.((part) => part.text ?? "").join("") ??
        final;
    }
  }
  return final || deltas.join("");
}

function collectCodexUsage(events) {
  const update = [...events]
    .reverse()
    .find((event) => event.method === "thread/tokenUsage/updated");
  const total = update?.params?.tokenUsage?.total;
  return {
    input_tokens: Number(total?.inputTokens ?? 0),
    output_tokens: Number(total?.outputTokens ?? 0)
  };
}

function summarizeEvents(events) {
  const counts = new Map();
  for (const event of events) {
    counts.set(event.method ?? "unknown", (counts.get(event.method ?? "unknown") ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([name, count]) => `- ${name}: ${count}`)
    .join("\n");
}

export class WorkflowRunner {
  constructor(services) {
    this.services = services;
    this.delivery = new GitDelivery(services.config, services.store);
  }

  async #policy(projectId) {
    const rows = await this.services.store.list(
      "automation_policies",
      (row) => row.project_id === projectId
    );
    return (
      rows[0] ?? {
        project_id: projectId,
        enabled: false,
        checks: [],
        auto_merge: true,
        auto_deploy: false
      }
    );
  }

  async #createRun(workflow, { agent, model, prompt }) {
    const run = await this.services.store.create(
      "runs",
      {
        project_id: workflow.project_id,
        task_id: workflow.task_id,
        workflow_id: workflow.id,
        status: "running",
        agent,
        model,
        author_id: null,
        executor_identity: "workflow-runner",
        prompt,
        classification: "internal",
        automatic: true,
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
        author_id: null,
        executor_identity: "workflow-runner",
        content: prompt,
        status: "completed",
        classification: "internal"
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

  async #assertModelAllowed(workflow, model, agent) {
    const project = await this.services.store.get(
      "projects",
      workflow.project_id
    );
    if (!project) throw new Error("Project not found");
    if (
      Array.isArray(project.allowed_models) &&
      !project.allowed_models.includes(model)
    ) {
      throw Object.assign(
        new Error(`Model ${model} is not allowed for this project`),
        { blocked: true }
      );
    }
    const routedThroughLiteLlm =
      Boolean(this.services.config.liteLlmApiKey) &&
      (model === "brain-code" || Boolean(process.env.DEEPSEEK_API_KEY));
    const provider = routedThroughLiteLlm
      ? "litellm"
      : priceForModel(model)?.provider;
    if (
      provider &&
      Array.isArray(project.allowed_providers) &&
      !project.allowed_providers.includes(provider)
    ) {
      throw Object.assign(
        new Error(`Provider ${provider} is not allowed for this project`),
        { blocked: true }
      );
    }
    await this.services.policy.assertExecutionAllowed({
      projectId: workflow.project_id,
      agent
    });
    return project;
  }

  async #completeRun(run, result) {
    const turn = await this.services.store.create(
      "turns",
      {
        project_id: run.project_id,
        run_id: run.id,
        sequence: 2,
        role: "agent",
        agent: run.agent,
        model: run.model,
        content: result.content,
        execution_summary: result.execution_summary ?? "",
        sources: result.sources ?? [],
        status: "completed",
        classification: run.classification,
        usage: result.usage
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
      result_turn_id: turn.id,
      codex_thread_id: result.codex_thread_id ?? null
    });
    return { turn, archivePath };
  }

  async #modelCall(workflow, {
    model,
    prompt,
    purpose,
    maxTokens = 4096,
    reserveUsd
  }) {
    await this.#assertModelAllowed(workflow, model, "deepseek");
    const reservation = await this.services.ledger.reserve({
      projectId: workflow.project_id,
      workflowId: workflow.id,
      model,
      amountUsd: reserveUsd,
      maxRunUsd: workflow.max_cost_usd
    });
    const run = await this.#createRun(workflow, {
      agent: "deepseek",
      model,
      prompt
    });
    try {
      const response = await this.services.models.complete({
        model,
        messages: [
          {
            role: "system",
            content:
              "You are a SharedBrain agent. Use only the supplied project context. Return visible conclusions, sources and limitations. Never include hidden reasoning."
          },
          { role: "user", content: prompt }
        ],
        maxTokens,
        temperature: 0,
        userId: `${workflow.project_id}-${purpose}`.replace(
          /[^A-Za-z0-9_-]/g,
          "_"
        )
      });
      await this.services.ledger.settle(reservation.id, {
        provider: "deepseek",
        model,
        upstream_model: response.upstream_model,
        ...response.usage
      });
      const completed = await this.#completeRun(run, {
        content: response.content,
        usage: response.usage,
        execution_summary: `- provider: deepseek\n- purpose: ${purpose}`
      });
      return { ...response, run, ...completed };
    } catch (error) {
      await this.services.ledger.release(reservation.id, error.message);
      await this.services.store.update("runs", run.id, {
        status: "failed",
        failed_at: nowIso(),
        error: error.message
      });
      throw error;
    }
  }

  async #classify(workflow, taskText) {
    if (workflow.pipeline) return workflow.pipeline;
    const result = await this.#modelCall(workflow, {
      model: "brain-fast",
      purpose: "classification",
      reserveUsd: Math.min(0.05, workflow.max_cost_usd),
      maxTokens: 200,
      prompt: `Classify this task as exactly one word: research, organize, or delivery.\n\n${taskText}`
    });
    const pipeline = result.content
      .toLowerCase()
      .match(/\b(research|organize|delivery)\b/)?.[1];
    if (!pipeline) throw new Error("Unable to classify workflow pipeline");
    await this.services.store.update("workflows", workflow.id, { pipeline });
    return pipeline;
  }

  async #context(workflow, taskText) {
    return this.services.search.search({
      projectId: workflow.project_id,
      query: taskText,
      includeShared: true,
      limit: 8
    });
  }

  async #knowledgeResult(workflow, result, pipeline) {
    const knowledge = await this.services.store.create(
      "knowledge",
      {
        project_id: workflow.project_id,
        source_project_id: workflow.project_id,
        source_run_id: result.run.id,
        title: `${workflow.title} - ${pipeline}`,
        content: result.content,
        fact_status: "proposed",
        classification: "internal",
        validation: [],
        limitations: ["Generated automatically; review before promotion."],
        curated_by: null,
        curated_identity: "workflow-runner"
      },
      "knw"
    );
    const archivePath = await this.services.archive.writeKnowledge({
      projectId: workflow.project_id,
      knowledge
    });
    await this.services.store.update("knowledge", knowledge.id, {
      archive_path: archivePath
    });
    return archivePath;
  }

  async execute(workflowId) {
    let workflow = await this.services.store.get("workflows", workflowId);
    if (!workflow) throw new Error("Workflow not found");
    if (workflow.status === "cancelled") return { status: "cancelled" };
    const policy = await this.#policy(workflow.project_id);
    if (!policy.enabled) {
      return this.services.workflows.updateState(workflow.id, "blocked", {
        error: "Automation policy is disabled for this project"
      });
    }
    await this.services.policy.assertExecutionAllowed({
      projectId: workflow.project_id,
      agent: "workflow"
    });
    const taskText = await fs.readFile(workflow.task_path, "utf8");
    await this.services.workflows.updateState(workflow.id, "planning");

    let delivery;
    let activeRun;
    try {
      const pipeline = await this.#classify(workflow, taskText);
      if (
        Array.isArray(policy.allowed_pipelines) &&
        !policy.allowed_pipelines.includes(pipeline)
      ) {
        throw Object.assign(
          new Error(`Pipeline ${pipeline} is not allowed for this project`),
          { blocked: true }
        );
      }
      workflow = await this.services.store.update("workflows", workflow.id, {
        pipeline
      });
      const context = await this.#context(workflow, taskText);
      const contextBlock = context
        .map((hit) => `SOURCE: ${hit.path}\n${hit.excerpt}`)
        .join("\n\n");

      if (pipeline === "research" || pipeline === "organize") {
        await this.services.workflows.updateState(workflow.id, "executing");
        const model =
          pipeline === "research" && workflow.depth === "deep"
            ? "brain-deep"
            : "brain-fast";
        const result = await this.#modelCall(workflow, {
          model,
          purpose: pipeline,
          reserveUsd: Math.min(
            workflow.max_cost_usd,
            model === "brain-deep" ? 0.8 : 0.2
          ),
          prompt: `PROJECT_ID: ${workflow.project_id}
TASK:
${taskText}

PROJECT AND SHARED CONTEXT:
${contextBlock}

Produce a concise ${pipeline} result with confirmed, inferred and proposed facts, sources and limitations.`
        });
        await this.services.workflows.updateState(workflow.id, "validating", {
          run_id: result.run.id
        });
        const knowledgePath = await this.#knowledgeResult(
          workflow,
          result,
          pipeline
        );
        const workflowCost =
          await this.services.ledger.workflowCost(workflow.id);
        return this.services.workflows.updateState(workflow.id, "delivered", {
          run_id: result.run.id,
          artifact_path: knowledgePath,
          cost_usd: workflowCost
        });
      }

      if (!this.services.config.liteLlmApiKey) {
        throw Object.assign(
          new Error(
            "Automated code delivery requires LITELLM_API_KEY; local ChatGPT sessions are not used for autonomous loops"
          ),
          { blocked: true }
        );
      }
      const codePrice = priceForModel("brain-code");
      if (!codePrice) {
        throw Object.assign(
          new Error(
            "Configure SHAREDBRAIN_BRAIN_CODE_INPUT_USD_PER_M and SHAREDBRAIN_BRAIN_CODE_OUTPUT_USD_PER_M"
          ),
          { blocked: true }
        );
      }
      const project = await this.#assertModelAllowed(
        workflow,
        "brain-code",
        "codex"
      );
      delivery = await this.delivery.prepare(workflow, project);
      await this.services.workflows.updateState(workflow.id, "executing", {
        branch: delivery.branch
      });
      const reservation = await this.services.ledger.reserve({
        projectId: workflow.project_id,
        workflowId: workflow.id,
        model: "brain-code",
        amountUsd: workflow.max_cost_usd,
        maxRunUsd: workflow.max_cost_usd
      });
      const run = await this.#createRun(workflow, {
        agent: "codex",
        model: "brain-code",
        prompt: taskText
      });
      activeRun = run;
      const codex = this.services.createCodex({
        cwd: delivery.worktreeRoot,
        model: "brain-code",
        env: {
          CODEX_HOME: path.join(
            this.services.config.root,
            ".sharedbrain",
            "codex"
          ),
          LITELLM_API_KEY: this.services.config.liteLlmApiKey,
          SHAREDBRAIN_PROJECT_ID: workflow.project_id,
          SHAREDBRAIN_WORKFLOW_ID: workflow.id
        }
      });
      let output;
      try {
        output = await codex.runTurn({
          cwd: delivery.worktreeRoot,
          model: "brain-code",
          prompt: `Execute this SharedBrain delivery task.

IMMUTABLE PROJECT_ID: ${workflow.project_id}
Work only in the current worktree.
Do not modify authentication, permissions, secrets, billing, payments, destructive migrations, data deletion, or security controls.
Run the project checks configured by the repository when useful.
Do not merge or deploy; SharedBrain handles delivery after validation.

TASK:
${taskText}

CONTEXT:
${contextBlock}`
        });
      } finally {
        await codex.stop();
      }
      const tokenUsage = collectCodexUsage(output.events);
      const measured = calculateCost("brain-code", tokenUsage);
      if (!measured) throw new Error("Codex usage could not be priced");
      await this.services.ledger.settle(reservation.id, {
        provider: codePrice.provider,
        model: "brain-code",
        upstream_model: codePrice.upstream_model,
        ...tokenUsage,
        cost_usd: measured.cost_usd
      });
      await this.#completeRun(run, {
        content: collectAgentText(output.events),
        usage: {
          ...tokenUsage,
          cost_usd: measured.cost_usd
        },
        execution_summary: summarizeEvents(output.events),
        sources: context.map((hit) => hit.path),
        codex_thread_id: output.threadId
      });
      activeRun = null;
      await this.services.workflows.updateState(workflow.id, "validating", {
        run_id: run.id,
        branch: delivery.branch
      });
      const validation = await this.delivery.validate(
        workflow,
        delivery,
        policy
      );
      if (validation.approval) {
        return this.services.workflows.updateState(workflow.id, "blocked", {
          run_id: run.id,
          branch: delivery.branch,
          approval_id: validation.approval.id,
          error: `Human approval required for: ${validation.criticalFiles.join(", ")}`
        });
      }
      const failedCheck = validation.checks.find((check) => !check.ok);
      if (failedCheck) {
        return this.services.workflows.updateState(workflow.id, "failed", {
          run_id: run.id,
          branch: delivery.branch,
          checks: validation.checks,
          error: `Check failed: ${failedCheck.command}`
        });
      }
      const published = await this.delivery.publish(
        workflow,
        delivery,
        policy
      );
      const workflowCost =
        await this.services.ledger.workflowCost(workflow.id);
      const delivered = await this.services.workflows.updateState(
        workflow.id,
        "delivered",
        {
          run_id: run.id,
          branch: delivery.branch,
          pull_request_url: published.pull_request_url,
          checks: validation.checks,
          cost_usd: workflowCost
        }
      );
      if (published.pull_request_url) await this.delivery.cleanup(delivery);
      return delivered;
    } catch (error) {
      if (activeRun) {
        await this.services.store.update("runs", activeRun.id, {
          status: "failed",
          failed_at: nowIso(),
          error: error.message
        });
      }
      const reservations = await this.services.store.list(
        "budget_reservations",
        (row) =>
          row.workflow_id === workflow.id && row.status === "reserved"
      );
      for (const reservation of reservations) {
        await this.services.ledger.release(reservation.id, error.message);
      }
      const status = error.blocked ? "blocked" : "failed";
      return this.services.workflows.updateState(workflow.id, status, {
        branch: delivery?.branch,
        error: error.message
      });
    }
  }
}
