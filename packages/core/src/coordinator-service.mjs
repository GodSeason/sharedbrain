import { nowIso } from "./ids.mjs";

function agentText(events) {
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
  return final || deltas.join("") || "Coordinator completed without a visible message.";
}

function tokenUsage(events) {
  const update = [...events]
    .reverse()
    .find((event) => event.method === "thread/tokenUsage/updated");
  const total = update?.params?.tokenUsage?.total;
  return {
    input_tokens: Number(total?.inputTokens ?? 0),
    output_tokens: Number(total?.outputTokens ?? 0)
  };
}

export class CoordinatorService {
  constructor(services) {
    this.services = services;
  }

  async getOrCreate(projectId) {
    const project = await this.services.store.get("projects", projectId);
    if (!project) throw new Error(`Project not found: ${projectId}`);
    return this.services.store.upsert(
      "project_coordinators",
      (row) => row.project_id === projectId,
      {
        project_id: projectId,
        agent: "codex",
        model: "brain-code",
        status: "idle",
        codex_thread_id: null,
        active_turn_id: null,
        last_handoff_id: null
      },
      "pco"
    );
  }

  async enqueue({
    projectId,
    workflowId = null,
    graphNodeId = null,
    originCaptureSessionId = null,
    originSource = null,
    originExternalSessionId = null,
    summary,
    sources = []
  }) {
    await this.getOrCreate(projectId);
    const handoff = await this.services.store.create(
      "handoffs",
      {
        project_id: projectId,
        workflow_id: workflowId,
        graph_node_id: graphNodeId,
        origin_capture_session_id: originCaptureSessionId,
        origin_source: originSource,
        origin_external_session_id: originExternalSessionId,
        summary,
        sources,
        status: "queued",
        attempts: 0
      },
      "hof"
    );
    const job = await this.services.queue.enqueue({
      project_id: projectId,
      type: "coordinator.handoff",
      payload: { handoff_id: handoff.id },
      idempotency_key: `coordinator:${handoff.id}`,
      priority: 80,
      max_attempts: 5
    });
    await this.services.events.publish("coordinator.handoff", {
      project_id: projectId,
      handoff_id: handoff.id,
      status: "queued"
    });
    return { handoff, job };
  }

  async process(handoffId) {
    const handoff = await this.services.store.get("handoffs", handoffId);
    if (!handoff) throw new Error(`Handoff not found: ${handoffId}`);
    if (handoff.status === "completed") return handoff;
    const coordinator = await this.getOrCreate(handoff.project_id);
    if (coordinator.status === "busy") {
      throw new Error("Project coordinator is busy");
    }
    if (!this.services.config.liteLlmApiKey) {
      return this.services.store.update("handoffs", handoff.id, {
        status: "blocked",
        error: "LITELLM_API_KEY is required for measured coordinator turns"
      });
    }
    if (!process.env.OPENAI_API_KEY) {
      return this.services.store.update("handoffs", handoff.id, {
        status: "blocked",
        error: "OPENAI_API_KEY is required for measured coordinator turns"
      });
    }
    const project = await this.services.store.get(
      "projects",
      handoff.project_id
    );
    const registered = await this.services.modelRegistry.resolve("brain-code", {
      projectId: handoff.project_id,
      capability: "integrate"
    });
    await this.services.store.update("project_coordinators", coordinator.id, {
      status: "busy",
      last_handoff_id: handoff.id
    });
    await this.services.store.update("handoffs", handoff.id, {
      status: "processing",
      attempts: Number(handoff.attempts ?? 0) + 1,
      started_at: nowIso()
    });

    const run = await this.services.store.create(
      "runs",
      {
        project_id: handoff.project_id,
        workflow_id: handoff.workflow_id,
        status: "running",
        agent: "codex-coordinator",
        model: "brain-code",
        prompt: handoff.summary,
        classification: "internal",
        automatic: true,
        executor_identity: "project-coordinator",
        started_at: nowIso()
      },
      "run"
    );
    const reservation = await this.services.ledger.reserve({
      projectId: handoff.project_id,
      workflowId: handoff.workflow_id,
      runId: run.id,
      model: "brain-code",
      amountUsd: Math.min(1, Number(project.budget_per_run_usd ?? 5)),
      maxRunUsd: Number(project.budget_per_run_usd ?? 5)
    });
    const codex = this.services.createCodex({
      cwd: project.working_directory,
      model: "brain-code",
      env: {
        CODEX_HOME: `${this.services.config.root}\\.sharedbrain\\codex`,
        LITELLM_API_KEY: this.services.config.liteLlmApiKey,
        SHAREDBRAIN_PROJECT_ID: handoff.project_id
      }
    });
    try {
      const output = await codex.runTurn({
        cwd: project.working_directory,
        model: "brain-code",
        threadId: coordinator.codex_thread_id,
        prompt: `You are the persistent SharedBrain coordinator for project ${handoff.project_id}.

Integrate the cooperative agents' visible conclusions into the project.
Use only this project and authorized shared context.
Verify claims before changing code. Run focused checks for any edit.
Do not expose secrets or private reasoning.

HANDOFF:
${handoff.summary}

SOURCES:
${handoff.sources.join("\n")}`
      });
      const usage = tokenUsage(output.events);
      const measured = this.services.modelRegistry.cost(registered, usage);
      await this.services.ledger.settle(reservation.id, {
        provider: registered.provider,
        model: registered.id,
        upstream_model: registered.upstream_model,
        ...measured
      });
      const content = agentText(output.events);
      const turn = await this.services.store.create(
        "turns",
        {
          project_id: handoff.project_id,
          run_id: run.id,
          sequence: 2,
          role: "agent",
          agent: "codex-coordinator",
          model: "brain-code",
          content,
          sources: handoff.sources,
          status: "completed",
          classification: "internal",
          usage: measured
        },
        "turn"
      );
      const archivePath = await this.services.archive.writeTurn({
        projectId: handoff.project_id,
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
        codex_thread_id: output.threadId
      });
      await this.services.store.update("project_coordinators", coordinator.id, {
        status: "idle",
        codex_thread_id: output.threadId,
        active_turn_id: null,
        last_completed_at: nowIso()
      });
      const completed = await this.services.store.update("handoffs", handoff.id, {
        status: "completed",
        completed_at: nowIso(),
        result_run_id: run.id,
        result_turn_id: turn.id,
        result: content,
        origin_delivery_status:
          handoff.origin_source === "codex" &&
          handoff.origin_external_session_id
            ? "queued"
            : "not_supported"
      });
      if (completed.origin_delivery_status === "queued") {
        await this.services.queue.enqueue({
          project_id: handoff.project_id,
          type: "coordinator.origin-delivery",
          payload: { handoff_id: handoff.id },
          idempotency_key: `coordinator-origin:${handoff.id}`,
          priority: 75,
          max_attempts: 5
        });
      }
      await this.services.events.publish("coordinator.handoff", {
        project_id: handoff.project_id,
        handoff_id: handoff.id,
        status: "completed",
        result_turn_id: turn.id
      });
      return completed;
    } catch (error) {
      await this.services.ledger.release(reservation.id, error.message);
      await this.services.store.update("runs", run.id, {
        status: "failed",
        failed_at: nowIso(),
        error: error.message
      });
      await this.services.store.update("project_coordinators", coordinator.id, {
        status: "idle",
        active_turn_id: null,
        error: error.message
      });
      await this.services.store.update("handoffs", handoff.id, {
        status: "failed",
        error: error.message
      });
      throw error;
    } finally {
      await codex.stop();
    }
  }

  async deliverOrigin(handoffId) {
    const handoff = await this.services.store.get("handoffs", handoffId);
    if (!handoff) throw new Error(`Handoff not found: ${handoffId}`);
    if (handoff.origin_delivery_status === "delivered") return handoff;
    if (
      handoff.status !== "completed" ||
      handoff.origin_source !== "codex" ||
      !handoff.origin_external_session_id
    ) {
      return this.services.store.update("handoffs", handoff.id, {
        origin_delivery_status: "not_supported"
      });
    }
    const project = await this.services.store.get(
      "projects",
      handoff.project_id
    );
    if (!process.env.OPENAI_API_KEY) {
      return this.services.store.update("handoffs", handoff.id, {
        origin_delivery_status: "blocked",
        origin_delivery_error:
          "OPENAI_API_KEY is required for measured origin delivery"
      });
    }
    const registered = await this.services.modelRegistry.resolve("brain-code", {
      projectId: handoff.project_id,
      capability: "integrate"
    });
    const prompt = `SharedBrain completed cooperative workflow ${handoff.workflow_id}.

Present this concise delivery update to the user. Preserve file, test and run
references. Do not start another task and do not expose private reasoning.

COORDINATOR RESULT:
${String(handoff.result ?? handoff.summary).slice(0, 12000)}`;
    const run = await this.services.store.create(
      "runs",
      {
        project_id: handoff.project_id,
        workflow_id: handoff.workflow_id,
        status: "running",
        agent: "codex-origin-delivery",
        model: "brain-code",
        prompt,
        classification: "internal",
        automatic: true,
        executor_identity: "origin-delivery",
        started_at: nowIso()
      },
      "run"
    );
    let reservation;
    const codex = this.services.createCodex({
      cwd: project.working_directory,
      model: "brain-code",
      env: {
        CODEX_HOME: `${this.services.config.root}\\.sharedbrain\\codex`,
        LITELLM_API_KEY: this.services.config.liteLlmApiKey,
        SHAREDBRAIN_PROJECT_ID: handoff.project_id
      }
    });
    try {
      reservation = await this.services.ledger.reserve({
        projectId: handoff.project_id,
        workflowId: handoff.workflow_id,
        runId: run.id,
        model: "brain-code",
        amountUsd: Math.min(
          0.25,
          Number(project.budget_per_run_usd ?? 5)
        ),
        maxRunUsd: Number(project.budget_per_run_usd ?? 5)
      });
      const output = await codex.runTurn({
        cwd: project.working_directory,
        model: "brain-code",
        threadId: handoff.origin_external_session_id,
        prompt
      });
      const usage = tokenUsage(output.events);
      const measured = this.services.modelRegistry.cost(registered, usage);
      await this.services.ledger.settle(reservation.id, {
        provider: registered.provider,
        model: registered.id,
        upstream_model: registered.upstream_model,
        ...measured
      });
      const content = agentText(output.events);
      const turn = await this.services.store.create(
        "turns",
        {
          project_id: handoff.project_id,
          run_id: run.id,
          sequence: 2,
          role: "agent",
          agent: "codex-origin-delivery",
          model: "brain-code",
          content,
          sources: handoff.sources,
          status: "completed",
          classification: "internal",
          usage: measured
        },
        "turn"
      );
      const archivePath = await this.services.archive.writeTurn({
        projectId: handoff.project_id,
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
        codex_thread_id: output.threadId
      });
      return this.services.store.update("handoffs", handoff.id, {
        origin_delivery_status: "delivered",
        origin_delivery_run_id: run.id,
        origin_delivered_at: nowIso()
      });
    } catch (error) {
      if (reservation) {
        await this.services.ledger.release(reservation.id, error.message);
      }
      await this.services.store.update("runs", run.id, {
        status: "failed",
        failed_at: nowIso(),
        error: error.message
      });
      await this.services.store.update("handoffs", handoff.id, {
        origin_delivery_status: "queued",
        origin_delivery_error: error.message
      });
      throw error;
    } finally {
      await codex.stop();
    }
  }
}
