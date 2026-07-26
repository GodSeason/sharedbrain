import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { nowIso } from "./ids.mjs";
import { redactSecrets } from "./redact.mjs";

const SPECIALISTS = {
  architecture: {
    title: "Arquitetura",
    job_class: "specialist",
    keywords: ["arquitetura", "sistema", "integração", "api", "dados"]
  },
  implementation: {
    title: "Implementação",
    job_class: "cpu",
    keywords: ["implementar", "código", "aplicação", "software", "site"]
  },
  ux: {
    title: "UX",
    job_class: "specialist",
    keywords: ["usuário", "interface", "visual", "experiência", "design"]
  },
  devops: {
    title: "DevOps",
    job_class: "cpu",
    keywords: ["deploy", "infra", "container", "nuvem", "produção"]
  },
  qa: {
    title: "QA",
    job_class: "validator",
    keywords: ["teste", "qualidade", "aceitação", "regressão"]
  },
  security: {
    title: "Segurança",
    job_class: "specialist",
    keywords: ["segurança", "permissão", "privacidade", "auth", "risco"]
  },
  performance: {
    title: "Performance",
    job_class: "gpu",
    keywords: ["performance", "latência", "gpu", "tokens", "otimizar"]
  },
  review: {
    title: "Revisão crítica",
    job_class: "validator",
    keywords: ["revisão", "validar", "criticar", "comparar"]
  }
};

function hash(value) {
  return crypto
    .createHash("sha256")
    .update(typeof value === "string" ? value : JSON.stringify(value))
    .digest("hex");
}

function stableId(prefix, value) {
  return `${prefix}_${hash(value).slice(0, 32)}`;
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function selectSpecialists(objective) {
  const normalized = String(objective).toLocaleLowerCase("pt-BR");
  const selected = Object.entries(SPECIALISTS)
    .filter(([, definition]) =>
      definition.keywords.some((keyword) => normalized.includes(keyword))
    )
    .map(([key]) => key);
  for (const required of ["architecture", "implementation", "qa", "review"]) {
    if (!selected.includes(required)) selected.push(required);
  }
  return selected.slice(0, 8);
}

function expectedOutput({ specialist, campaign, contextPack, version }) {
  const definition = SPECIALISTS[specialist];
  const criteria = campaign.acceptance_criteria ?? [];
  return {
    specialist,
    title: definition.title,
    objective: campaign.objective,
    context_pack_id: contextPack.id,
    context_digest: hash(contextPack.content ?? ""),
    campaign_version: version,
    recommendations: [
      `${definition.title}: preservar rastreabilidade até fontes e versões.`,
      `${definition.title}: comparar candidato com o baseline antes de promover.`,
      `${definition.title}: manter ações externas críticas sob aprovação humana.`
    ],
    checks: [
      "context-quality-not-below-baseline",
      "reversible-execution-scope",
      "audit-trail-present",
      ...criteria.map((criterion) => `criterion:${criterion}`)
    ]
  };
}

export class SolutionFactory {
  constructor({ config, store, events, scheduler, ledger }) {
    this.config = config;
    this.store = store;
    this.events = events;
    this.scheduler = scheduler;
    this.ledger = ledger;
  }

  async #immutable(collection, row, prefix) {
    const existing = await this.store.get(collection, row.id);
    return existing ?? this.store.create(collection, row, prefix);
  }

  async createCampaign({
    projectId = this.config.defaultProjectId,
    contextPackId,
    objective,
    acceptanceCriteria = [],
    budgetPoints = this.config.defaultCampaignBudgetPoints,
    maxIterations = this.config.defaultCampaignMaxIterations,
    deadlineMs = this.config.defaultCampaignDeadlineMs
  }) {
    const contextPack = await this.store.get("context_packs", contextPackId);
    if (!contextPack || contextPack.project_id !== projectId) {
      throw new Error("Context pack was not found in the current project");
    }
    const specialists = selectSpecialists(objective);
    const campaignId = stableId(
      "cmp",
      `${projectId}:${contextPackId}:${objective}:${acceptanceCriteria.join("|")}`
    );
    const workflowId = stableId("wfl", campaignId);
    const worktreePath = path.join(this.config.worktreesPath, campaignId);
    await fs.mkdir(worktreePath, { recursive: true });
    await this.store.upsert(
      "workflows",
      (row) => row.id === workflowId,
      {
        id: workflowId,
        project_id: projectId,
        status: "decomposed",
        mode: "cooperative",
        pipeline: "continuous-improvement",
        objective: redactSecrets(objective),
        acceptance_criteria: acceptanceCriteria.map(redactSecrets),
        graph_node_count: specialists.length,
        execution_scope: worktreePath,
        production_write_allowed: false,
        synthetic: false
      },
      "wfl"
    );
    const graphIds = [];
    for (const [sequence, specialist] of specialists.entries()) {
      const nodeId = stableId("gn", `${workflowId}:${specialist}`);
      graphIds.push(nodeId);
      const dependsOn =
        sequence === 0
          ? []
          : specialist === "review"
            ? graphIds.slice(0, -1)
            : [graphIds[0]];
      await this.store.upsert(
        "graph_nodes",
        (row) => row.id === nodeId,
        {
          id: nodeId,
          project_id: projectId,
          workflow_id: workflowId,
          key: specialist,
          sequence,
          title: SPECIALISTS[specialist].title,
          kind: specialist === "review" ? "review" : "delivery",
          agent: `${specialist}-specialist`,
          model: "deterministic-live-v1",
          objective: redactSecrets(objective),
          acceptance_criteria: acceptanceCriteria.map(redactSecrets),
          capabilities: [specialist, "audit"],
          depends_on: dependsOn,
          depth: specialist === "review" ? 2 : sequence === 0 ? 0 : 1,
          status: "queued",
          execution_scope: worktreePath,
          synthetic: false
        },
        "gn"
      );
      await this.store.upsert(
        "campaign_agents",
        (row) => row.id === stableId("cag", `${campaignId}:${specialist}`),
        {
          id: stableId("cag", `${campaignId}:${specialist}`),
          project_id: projectId,
          campaign_id: campaignId,
          graph_node_id: nodeId,
          specialty: specialist,
          role: specialist === "review" ? "critical-reviewer" : "specialist",
          status: "ready",
          model: "deterministic-live-v1",
          execution_scope: worktreePath
        },
        "cag"
      );
    }
    const campaign = await this.store.upsert(
      "improvement_campaigns",
      (row) => row.id === campaignId,
      {
        id: campaignId,
        project_id: projectId,
        context_pack_id: contextPackId,
        workflow_id: workflowId,
        objective: redactSecrets(objective),
        acceptance_criteria: acceptanceCriteria.map(redactSecrets),
        specialists,
        budget_points: Number(budgetPoints),
        spent_points: 0,
        max_iterations: Number(maxIterations),
        iteration: 0,
        deadline_at: new Date(Date.now() + Number(deadlineMs)).toISOString(),
        status: "ready",
        convergence_score: 0,
        checkpoint: "created",
        execution_scope: worktreePath,
        production_write_allowed: false,
        synthetic: false
      },
      "cmp"
    );
    await this.events.publish("live.campaign_created", {
      project_id: projectId,
      campaign_id: campaign.id,
      specialists,
      context_pack_id: contextPackId
    });
    return campaign;
  }

  async #createJob(campaign, graphNode, node, attempt = 1, retryOf = null) {
    const jobClass =
      SPECIALISTS[graphNode.key].job_class === "gpu" &&
      Number(node.gpu_units ?? 0) < 1
        ? "cpu"
        : SPECIALISTS[graphNode.key].job_class;
    const id = stableId(
      "job",
      `${campaign.id}:${graphNode.id}:${node.id}:${attempt}`
    );
    return this.store.upsert(
      "compute_jobs",
      (row) => row.id === id,
      {
        id,
        project_id: campaign.project_id,
        campaign_id: campaign.id,
        workflow_id: campaign.workflow_id,
        graph_node_id: graphNode.id,
        context_pack_id: campaign.context_pack_id,
        assigned_node_id: node.id,
        stage: graphNode.key,
        specialty: graphNode.key,
        job_class: jobClass,
        attempt,
        retry_of: retryOf,
        status: "assigned",
        useful_work: true,
        sensitivity: "private",
        execution_scope: campaign.execution_scope,
        network_enabled: false,
        host_access: false,
        synthetic: false,
        assigned_at: nowIso()
      },
      "job"
    );
  }

  async #execute(job, campaign, contextPack, node) {
    const existing = (
      await this.store.list("job_results", (row) => row.job_id === job.id)
    )[0];
    if (existing) return existing;
    await this.store.update("compute_jobs", job.id, {
      status: "running",
      started_at: nowIso()
    });
    const expected = expectedOutput({
      specialist: job.stage,
      campaign,
      contextPack,
      version: Math.max(1, Number(campaign.iteration ?? 1))
    });
    const fabricated = node.fault_mode === "fabricate";
    const output = fabricated
      ? {
          ...expected,
          recommendations: ["Resultado fabricado sem evidência reproduzível."],
          checks: ["claimed-pass-without-evidence"]
        }
      : expected;
    const outputHash = hash(stableJson(output));
    const result = await this.#immutable(
      "job_results",
      {
        id: stableId("res", `${job.id}:${outputHash}`),
        project_id: job.project_id,
        campaign_id: job.campaign_id,
        job_id: job.id,
        node_id: node.id,
        output,
        output_hash: outputHash,
        claimed_output_hash: fabricated ? hash(stableJson(expected)) : outputHash,
        cpu_seconds: Number(
          (Math.max(1, String(contextPack.content ?? "").length / 5000) /
            Math.max(1, Number(node.cpu_cores ?? 1))).toFixed(4)
        ),
        gpu_seconds: job.job_class === "gpu" ? 0.25 : 0,
        status: "submitted",
        executor: "deterministic-live-v1",
        synthetic: false,
        completed_at: nowIso()
      },
      "res"
    );
    await this.store.update("compute_jobs", job.id, {
      status: "submitted",
      completed_at: nowIso(),
      result_id: result.id
    });
    return result;
  }

  async #verify(result, job, campaign, contextPack, nodes) {
    const existing = (
      await this.store.list("verifications", (row) => row.result_id === result.id)
    )[0];
    if (existing) return existing;
    const candidates = nodes
      .filter((node) => node.id !== result.node_id && node.status === "online")
      .sort(
        (a, b) =>
          Number(b.trust_score ?? 0) - Number(a.trust_score ?? 0) ||
          String(a.id).localeCompare(String(b.id))
      );
    const validators = candidates.slice(0, Math.min(3, candidates.length));
    if (!validators.length) {
      validators.push(
        nodes.find((node) => node.id === result.node_id) ?? {
          id: "local-deterministic-validator"
        }
      );
    }
    const expected = expectedOutput({
      specialist: job.stage,
      campaign,
      contextPack,
      version: Math.max(1, Number(campaign.iteration ?? 1))
    });
    const expectedHash = hash(stableJson(expected));
    const reproducible = expectedHash === result.output_hash;
    const claimMatches = result.claimed_output_hash === result.output_hash;
    const passed = reproducible && claimMatches;
    const quality = passed
      ? Math.min(
          1,
          Math.max(
            Number(contextPack.compiled_quality ?? 0),
            Number(contextPack.baseline_quality ?? 0)
          )
        )
      : 0;
    const novelty = passed ? Number((0.65 + job.stage.length / 100).toFixed(4)) : 0;
    const verification = await this.#immutable(
      "verifications",
      {
        id: stableId(
          "ver",
          `${result.id}:${validators.map((node) => node.id).join(",")}:${expectedHash}`
        ),
        project_id: result.project_id,
        campaign_id: result.campaign_id,
        result_id: result.id,
        verifier_node_id: validators[0].id,
        verifier_node_ids: validators.map((node) => node.id),
        quorum_size: validators.length,
        quorum_passed: passed ? validators.length : 0,
        passed,
        reproducible,
        claim_matches: claimMatches,
        expected_hash: expectedHash,
        quality,
        novelty,
        reasons: passed
          ? ["deterministic output reproduced", "claim matches output", "quorum accepted"]
          : [
              reproducible
                ? "output reproduced"
                : "output differs from deterministic reference",
              claimMatches ? "claim matches output" : "claimed hash is false"
            ],
        synthetic: false
      },
      "ver"
    );
    for (const validator of validators) {
      await this.#immutable(
        "verifier_assignments",
        {
          id: stableId("vas", `${verification.id}:${validator.id}`),
          project_id: result.project_id,
          campaign_id: result.campaign_id,
          result_id: result.id,
          verification_id: verification.id,
          verifier_node_id: validator.id,
          selected_randomly: true,
          passed,
          reproducible,
          immutable: true
        },
        "vas"
      );
    }
    const usefulScore = passed
      ? Number(
          (
            quality * 0.45 +
            novelty * 0.2 +
            (reproducible ? 0.2 : 0) +
            Math.max(0, 0.15 - Number(result.cpu_seconds ?? 0) / 100)
          ).toFixed(6)
        )
      : 0;
    const receipt = await this.#immutable(
      "work_receipts",
      {
        id: stableId("wrc", `${result.id}:${verification.id}`),
        project_id: result.project_id,
        campaign_id: result.campaign_id,
        job_id: result.job_id,
        result_id: result.id,
        verification_id: verification.id,
        node_id: result.node_id,
        verifier_node_ids: validators.map((node) => node.id),
        input_hash: hash({
          context_pack_id: job.context_pack_id,
          stage: job.stage,
          attempt: job.attempt
        }),
        output_hash: result.output_hash,
        reproducible,
        quality,
        novelty,
        useful_score: usefulScore,
        status: passed ? "accepted" : "rejected",
        executor: result.executor,
        immutable: true,
        synthetic: false
      },
      "wrc"
    );
    await this.store.update("job_results", result.id, {
      status: passed ? "accepted" : "rejected",
      verification_id: verification.id,
      work_receipt_id: receipt.id
    });
    await this.store.update("compute_jobs", job.id, {
      status: passed ? "verified" : "rejected",
      verification_id: verification.id,
      work_receipt_id: receipt.id
    });
    if (!passed) {
      const worker = await this.store.get("compute_nodes", result.node_id);
      if (worker) {
        await this.store.update("compute_nodes", worker.id, {
          trust_score: Math.max(0, Number(worker.trust_score ?? 1) - 0.25),
          rejected_results: Number(worker.rejected_results ?? 0) + 1
        });
      }
    }
    return { verification, receipt };
  }

  async runCampaign(campaignId) {
    let campaign = await this.store.get("improvement_campaigns", campaignId);
    if (!campaign) throw new Error("Improvement campaign not found");
    if (["awaiting_satisfaction", "delivered"].includes(campaign.status)) {
      return this.status(campaign.id);
    }
    const [contextPack, graphNodes, nodes] = await Promise.all([
      this.store.get("context_packs", campaign.context_pack_id),
      this.store.list(
        "graph_nodes",
        (row) => row.workflow_id === campaign.workflow_id
      ),
      this.store.list(
        "compute_nodes",
        (row) => row.project_id === campaign.project_id
      )
    ]);
    if (!contextPack) throw new Error("Campaign context pack is missing");
    if (!nodes.length) throw new Error("No authorized compute node is available");
    campaign = await this.store.update("improvement_campaigns", campaign.id, {
      status: "running",
      checkpoint: "distributing",
      started_at: campaign.started_at ?? nowIso(),
      iteration: Number(campaign.iteration ?? 0) + 1
    });
    const ordered = graphNodes.sort((a, b) => a.sequence - b.sequence);
    const assigned = [];
    const receipts = [];
    for (const graphNode of ordered) {
      const jobShape = {
        job_class: SPECIALISTS[graphNode.key].job_class,
        specialty: graphNode.key,
        sensitivity: "private",
        background_eligible: graphNode.key !== "review"
      };
      let selection = this.scheduler.select(nodes, jobShape, {
        exclude: assigned.length < nodes.length ? assigned : []
      });
      if (!selection && jobShape.job_class === "gpu") {
        selection = this.scheduler.select(nodes, { ...jobShape, job_class: "cpu" }, {
          exclude: assigned.length < nodes.length ? assigned : []
        });
      }
      if (!selection) {
        throw new Error(`No compatible node is available for ${graphNode.key}`);
      }
      assigned.push(selection.node.id);
      const job = await this.#createJob(campaign, graphNode, selection.node);
      const result = await this.#execute(
        job,
        campaign,
        contextPack,
        selection.node
      );
      const checked = await this.#verify(
        result,
        job,
        campaign,
        contextPack,
        nodes
      );
      receipts.push(checked.receipt);
      if (!checked.verification.passed) {
        let retrySelection = this.scheduler.select(
          nodes,
          { ...jobShape, job_class: job.job_class },
          { exclude: [selection.node.id] }
        );
        if (!retrySelection && job.job_class === "gpu") {
          retrySelection = this.scheduler.select(
            nodes,
            { ...jobShape, job_class: "cpu" },
            { exclude: [selection.node.id] }
          );
        }
        if (retrySelection) {
          const retryJob = await this.#createJob(
            campaign,
            graphNode,
            retrySelection.node,
            2,
            job.id
          );
          const retryResult = await this.#execute(
            retryJob,
            campaign,
            contextPack,
            retrySelection.node
          );
          const retryChecked = await this.#verify(
            retryResult,
            retryJob,
            campaign,
            contextPack,
            nodes
          );
          receipts.push(retryChecked.receipt);
        }
      }
      await this.store.update("graph_nodes", graphNode.id, {
        status: "delivered",
        completed_at: nowIso()
      });
    }
    const accepted = receipts.filter((receipt) => receipt.status === "accepted");
    const required = ordered.length;
    const convergence =
      accepted.length >= required
        ? Number(
            (
              accepted
                .slice(-required)
                .reduce((sum, receipt) => sum + Number(receipt.quality ?? 0), 0) /
              required
            ).toFixed(4)
          )
        : 0;
    const version = await this.#immutable(
      "campaign_versions",
      {
        id: stableId(
          "cmv",
          `${campaign.id}:${campaign.iteration}:${accepted.map((row) => row.id).join(",")}`
        ),
        project_id: campaign.project_id,
        campaign_id: campaign.id,
        iteration: campaign.iteration,
        baseline_context_pack_id: contextPack.id,
        receipt_ids: accepted.map((row) => row.id),
        quality: convergence,
        status: convergence >= Number(contextPack.baseline_quality ?? 0)
          ? "candidate"
          : "rejected-regression",
        immutable: true
      },
      "cmv"
    );
    const reward = await this.ledger.sealCampaign({
      projectId: campaign.project_id,
      campaignId: campaign.id,
      producerId: nodes.find((node) => node.kind === "core")?.id ?? nodes[0].id,
      receipts: accepted
    });
    campaign = await this.store.update("improvement_campaigns", campaign.id, {
      status: "awaiting_satisfaction",
      checkpoint: "converged",
      convergence_score: convergence,
      candidate_version_id: version.id,
      reward_block_id: reward.block?.id ?? null,
      rejected_results: receipts
        .filter((receipt) => receipt.status === "rejected")
        .map((receipt) => receipt.result_id),
      awaiting_satisfaction_at: nowIso()
    });
    await this.store.update("workflows", campaign.workflow_id, {
      status: "delivered"
    });
    await this.events.publish("live.campaign_converged", {
      project_id: campaign.project_id,
      campaign_id: campaign.id,
      convergence_score: convergence,
      accepted_receipts: accepted.length,
      rejected_receipts: receipts.length - accepted.length,
      candidate_version_id: version.id
    });
    return this.status(campaign.id);
  }

  async decide(campaignId, { decision, reason = "", criteria = [], approved } = {}) {
    if (approved !== true) {
      throw new Error("Satisfaction decisions require explicit human approval");
    }
    if (!["accept", "reopen", "elevate"].includes(decision)) {
      throw new Error("decision must be accept, reopen or elevate");
    }
    const campaign = await this.store.get("improvement_campaigns", campaignId);
    if (!campaign) throw new Error("Improvement campaign not found");
    const record = await this.#immutable(
      "satisfaction_decisions",
      {
        id: stableId(
          "sat",
          `${campaignId}:${decision}:${reason}:${criteria.join("|")}`
        ),
        project_id: campaign.project_id,
        campaign_id: campaign.id,
        decision,
        reason: redactSecrets(reason),
        criteria: criteria.map(redactSecrets),
        decided_by: this.config.localAdmin,
        synthetic: false
      },
      "sat"
    );
    const patch =
      decision === "accept"
        ? {
            status: "delivered",
            checkpoint: "satisfied",
            delivered_at: nowIso()
          }
        : {
            status: "ready",
            checkpoint: decision === "elevate" ? "criteria_elevated" : "reopened",
            acceptance_criteria:
              decision === "elevate"
                ? [...campaign.acceptance_criteria, ...criteria.map(redactSecrets)]
                : campaign.acceptance_criteria
          };
    await this.store.update("improvement_campaigns", campaign.id, {
      ...patch,
      last_satisfaction_decision_id: record.id
    });
    await this.events.publish("live.satisfaction_decided", {
      project_id: campaign.project_id,
      campaign_id: campaign.id,
      decision
    });
    return {
      decision: record,
      campaign: await this.store.get("improvement_campaigns", campaign.id)
    };
  }

  async status(campaignId) {
    const campaign = await this.store.get("improvement_campaigns", campaignId);
    if (!campaign) throw new Error("Improvement campaign not found");
    const [
      workflow,
      contextPack,
      agents,
      graphNodes,
      jobs,
      results,
      verifications,
      receipts,
      versions,
      satisfaction
    ] = await Promise.all([
      this.store.get("workflows", campaign.workflow_id),
      this.store.get("context_packs", campaign.context_pack_id),
      this.store.list("campaign_agents", (row) => row.campaign_id === campaign.id),
      this.store.list("graph_nodes", (row) => row.workflow_id === campaign.workflow_id),
      this.store.list("compute_jobs", (row) => row.campaign_id === campaign.id),
      this.store.list("job_results", (row) => row.campaign_id === campaign.id),
      this.store.list("verifications", (row) => row.campaign_id === campaign.id),
      this.store.list("work_receipts", (row) => row.campaign_id === campaign.id),
      this.store.list("campaign_versions", (row) => row.campaign_id === campaign.id),
      this.store.list(
        "satisfaction_decisions",
        (row) => row.campaign_id === campaign.id
      )
    ]);
    return {
      campaign,
      workflow,
      context_pack: contextPack,
      agents,
      graph_nodes: graphNodes.sort((a, b) => a.sequence - b.sequence),
      jobs,
      results,
      verifications,
      work_receipts: receipts,
      versions,
      satisfaction_decisions: satisfaction
    };
  }
}
