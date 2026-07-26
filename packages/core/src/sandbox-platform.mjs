import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { EventBus } from "./event-bus.mjs";
import { FileStore } from "./file-store.mjs";
import { createId, nowIso } from "./ids.mjs";
import { MarkdownArchive } from "./markdown-archive.mjs";
import { redactSecrets } from "./redact.mjs";
import { SandboxArchive } from "./sandbox-archive.mjs";
import { DeterministicSandboxExecutor } from "./sandbox-executor.mjs";
import { SandboxRewardStages } from "./sandbox-rewards.mjs";

const MEMORY_KINDS = new Set([
  "fact",
  "preference",
  "decision",
  "evidence",
  "summary"
]);
const LAYERS = ["device", "tenant", "global"];
const STAGES = ["architecture", "implementation", "qa", "performance", "review"];
const STOPWORDS = new Set([
  "a",
  "as",
  "com",
  "da",
  "de",
  "do",
  "e",
  "em",
  "o",
  "os",
  "para",
  "por",
  "que",
  "the",
  "with"
]);

function hash(value) {
  return crypto
    .createHash("sha256")
    .update(typeof value === "string" ? value : JSON.stringify(value))
    .digest("hex");
}

function stableId(prefix, value) {
  return `${prefix}_${hash(value).slice(0, 32)}`;
}

function tokens(text) {
  return [
    ...new Set(
      String(text)
        .toLocaleLowerCase("pt-BR")
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .split(/[^a-z0-9_]+/)
        .filter((token) => token.length > 2 && !STOPWORDS.has(token))
    )
  ];
}

function estimateTokens(text) {
  return Math.max(1, Math.ceil(String(text).length / 4));
}

function qualityScore(content, requirements) {
  const required = tokens(requirements);
  if (!required.length) return 1;
  const present = new Set(tokens(content));
  const matched = required.filter((token) => present.has(token)).length;
  return Number((matched / required.length).toFixed(4));
}

function normalizeKind(value) {
  const kind = String(value).trim().toLowerCase();
  return MEMORY_KINDS.has(kind) ? kind : "summary";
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

function expectedPayload(job, campaign) {
  return {
    stage: job.stage,
    objective: campaign.objective,
    context_pack_id: campaign.context_pack_id,
    instructions: {
      architecture:
        "Define project boundaries, interfaces, provenance and failure containment.",
      implementation:
        "Produce a minimal implementation plan with deterministic, testable outputs.",
      qa: "Validate acceptance criteria, isolation, idempotency and audit trails.",
      performance:
        "Measure context size, deterministic execution cost and useful-work efficiency.",
      review:
        "Review evidence, rejected work and readiness for human satisfaction."
    },
    checks: {
      architecture: ["project-isolated", "synthetic-only"],
      implementation: ["deterministic-output", "traceable-sources"],
      qa: ["tests-pass", "malicious-node-rejected"],
      performance: ["token-metrics-recorded", "points-budget-respected"],
      review: ["independent-verification", "human-satisfaction-required"]
    }
  };
}

export class SandboxPlatform {
  constructor(config, options = {}) {
    if (config.profile !== "sandbox" || config.syntheticOnly !== true) {
      throw new Error("SandboxPlatform requires a synthetic-only sandbox profile");
    }
    this.config = config;
    this.store = options.store ?? new FileStore(config);
    this.events = options.events ?? new EventBus(config);
    this.archive = options.archive ?? new SandboxArchive(config);
    this.turnArchive = options.turnArchive ?? new MarkdownArchive(config);
    this.executor = options.executor ?? new DeterministicSandboxExecutor();
    this.rewardStages = options.rewardStages ?? new SandboxRewardStages();
  }

  async init() {
    await Promise.all([
      fs.mkdir(this.config.projectsPath, { recursive: true }),
      fs.mkdir(this.config.sharedPath, { recursive: true }),
      fs.mkdir(this.config.artifactsPath, { recursive: true })
    ]);
    await this.store.init();
    const projectId = this.config.defaultProjectId;
    await this.store.upsert(
      "projects",
      (row) => row.id === projectId,
      {
        id: projectId,
        name: "SharedBrain 2.0 Synthetic Sandbox",
        classification: "synthetic",
        status: "active",
        working_directory: this.config.sandboxRoot,
        context_directory: path.join(this.config.projectsPath, projectId),
        budget_per_run_usd: 0,
        budget_per_day_usd: 0,
        allowed_providers: ["deterministic-sandbox"],
        allowed_models: ["synthetic-deterministic"]
      },
      "prj"
    );
    await this.store.upsert(
      "memberships",
      (row) =>
        row.user_id === this.config.localAdmin && row.project_id === projectId,
      {
        user_id: this.config.localAdmin,
        project_id: projectId,
        role: "owner"
      },
      "mem"
    );
    return this.store.get("projects", projectId);
  }

  async #createImmutable(collection, row, prefix) {
    const existing = await this.store.get(collection, row.id);
    if (existing) return existing;
    return this.store.create(collection, row, prefix);
  }

  async generateScenario({
    projectId = this.config.defaultProjectId,
    scenario = "software-project"
  } = {}) {
    await this.init();
    if (scenario !== "software-project") {
      throw new Error(`Unsupported synthetic scenario: ${scenario}`);
    }
    const scenarioId = stableId("scn", `${projectId}:${scenario}:v1`);
    const definitions = [
      {
        kind: "chat",
        name: "Synthetic development chat",
        layer: "device",
        content: [
          "FACT: The client needs a project dashboard for distributed AI work.",
          "PREFERENCE: Prefer a dark visual system with dense but readable information.",
          "DECISION: Use accessible HTML, deterministic APIs and project isolation.",
          "EVIDENCE: The acceptance test requires keyboard navigation and audit trails."
        ].join("\n")
      },
      {
        kind: "browser",
        name: "Synthetic browser research",
        layer: "device",
        content: [
          "FACT: Comparable dashboards group work by campaign, node and verification.",
          "PREFERENCE: Prefer compact tables for exact compute and reward metrics.",
          "EVIDENCE: Progressive disclosure reduces visual overload."
        ].join("\n")
      },
      {
        kind: "documents",
        name: "Synthetic product documents",
        layer: "tenant",
        content: [
          "DECISION: Raw synthetic events remain immutable and derived memory is versioned.",
          "FACT: Human satisfaction is required before a campaign is delivered.",
          "SUMMARY: The product optimizes for quality, provenance and long-running refinement."
        ].join("\n")
      },
      {
        kind: "finance",
        name: "Synthetic project budget",
        layer: "tenant",
        content: [
          "FACT: The sandbox uses points with no monetary value.",
          "DECISION: Rewards depend on accepted useful work, quality and novelty.",
          "EVIDENCE: Rejected or fraudulent work receives zero points."
        ].join("\n")
      },
      {
        kind: "telemetry",
        name: "Synthetic compute telemetry",
        layer: "global",
        content: [
          "FACT: The simulated network includes local, tenant and public nodes.",
          "FACT: Nodes expose CPU, GPU and RAM capabilities.",
          "EVIDENCE: Deterministic verification can reproduce honest job outputs.",
          "SUMMARY: The global catalog contains only synthetic published material."
        ].join("\n")
      }
    ];

    const sources = [];
    const objects = [];
    const units = [];
    for (const definition of definitions) {
      const sourceId = stableId(
        "dsrc",
        `${scenarioId}:${definition.kind}:${definition.layer}`
      );
      const source = await this.store.upsert(
        "data_sources",
        (row) => row.id === sourceId,
        {
          id: sourceId,
          project_id: projectId,
          scenario_id: scenarioId,
          kind: definition.kind,
          name: definition.name,
          layer: definition.layer,
          synthetic: true,
          status: "active"
        },
        "dsrc"
      );
      sources.push(source);
      const objectId = stableId("dobj", `${sourceId}:${hash(definition.content)}`);
      const object = await this.#createImmutable(
        "data_objects",
        {
          id: objectId,
          project_id: projectId,
          source_id: source.id,
          scenario_id: scenarioId,
          layer: definition.layer,
          media_type: "text/plain",
          content: definition.content,
          content_hash: hash(definition.content),
          synthetic: true,
          immutable: true,
          published: definition.layer === "global"
        },
        "dobj"
      );
      objects.push(object);
      await this.archive.write({
        projectId,
        collection: "data-objects",
        id: object.id,
        title: definition.name,
        body: definition.content,
        attributes: {
          source_id: source.id,
          layer: object.layer,
          content_hash: object.content_hash
        }
      });
      units.push(...(await this.deriveMemory(object)));
    }

    const prompt =
      "Build an accessible project dashboard for distributed AI campaigns with compute and reward audit trails.";
    const response =
      "A dashboard architecture was produced with campaign, node, verification and reward views.";
    const runId = stableId("run", `${scenarioId}:chat`);
    const run = await this.#createImmutable(
      "runs",
      {
        id: runId,
        project_id: projectId,
        status: "completed",
        agent: "synthetic-chat",
        model: "synthetic-deterministic",
        author_id: this.config.localAdmin,
        prompt,
        classification: "synthetic",
        scenario_id: scenarioId,
        completed_at: nowIso()
      },
      "run"
    );
    for (const [sequence, role, content] of [
      [1, "user", prompt],
      [2, "agent", response]
    ]) {
      const turnId = stableId("turn", `${runId}:${sequence}:${content}`);
      const turn = await this.#createImmutable(
        "turns",
        {
          id: turnId,
          project_id: projectId,
          run_id: run.id,
          sequence,
          role,
          content,
          agent: role === "agent" ? "synthetic-chat" : "user",
          model: role === "agent" ? "synthetic-deterministic" : "",
          author_id: this.config.localAdmin,
          classification: "synthetic",
          status: "completed",
          fact_status: "confirmed",
          usage: {
            input_tokens: role === "user" ? estimateTokens(content) : 0,
            output_tokens: role === "agent" ? estimateTokens(content) : 0,
            cost_usd: 0
          }
        },
        "turn"
      );
      const archivePath = await this.turnArchive.writeTurn({
        projectId,
        run,
        turn
      });
      if (!turn.archive_path) {
        await this.store.update("turns", turn.id, { archive_path: archivePath });
      }
    }
    await this.events.publish("sandbox.scenario_generated", {
      project_id: projectId,
      scenario_id: scenarioId,
      sources: sources.length,
      data_objects: objects.length,
      memory_units: units.length
    });
    return {
      id: scenarioId,
      project_id: projectId,
      prompt,
      response,
      objective: prompt,
      acceptance_criteria: [
        "Keyboard navigation works",
        "Every result has an audit trail",
        "Compute and rewards are visible",
        "Fraudulent work receives no reward"
      ],
      sources,
      data_objects: objects,
      memory_units: units,
      run
    };
  }

  async ingestCompletedResponse({
    projectId = this.config.defaultProjectId,
    synthetic,
    prompt,
    response,
    objective = prompt,
    acceptanceCriteria = [],
    autoRun = true
  }) {
    if (synthetic !== true) {
      throw new Error("Sandbox response ingestion requires synthetic: true");
    }
    if (!prompt || !response) {
      throw new Error("prompt and response are required");
    }
    await this.init();
    const safePrompt = redactSecrets(prompt);
    const safeResponse = redactSecrets(response);
    const responseKey = `${projectId}:${safePrompt}:${safeResponse}`;
    const sourceId = stableId("dsrc", `${responseKey}:completed-response`);
    const source = await this.store.upsert(
      "data_sources",
      (row) => row.id === sourceId,
      {
        id: sourceId,
        project_id: projectId,
        kind: "chat",
        name: "Synthetic completed response",
        layer: "device",
        synthetic: true,
        status: "active"
      },
      "dsrc"
    );
    const content = [
      `SUMMARY: ${safePrompt}`,
      `EVIDENCE: ${safeResponse}`,
      "DECISION: Start a refinement campaign for the completed synthetic response."
    ].join("\n");
    const objectId = stableId("dobj", `${source.id}:${hash(content)}`);
    const object = await this.#createImmutable(
      "data_objects",
      {
        id: objectId,
        project_id: projectId,
        source_id: source.id,
        layer: "device",
        media_type: "text/plain",
        content,
        content_hash: hash(content),
        synthetic: true,
        immutable: true,
        published: false
      },
      "dobj"
    );
    const memoryUnits = await this.deriveMemory(object);
    const runId = stableId("run", `${responseKey}:completed`);
    const run = await this.#createImmutable(
      "runs",
      {
        id: runId,
        project_id: projectId,
        status: "completed",
        agent: "synthetic-chat",
        model: "synthetic-deterministic",
        author_id: this.config.localAdmin,
        prompt: safePrompt,
        classification: "synthetic",
        completed_at: nowIso()
      },
      "run"
    );
    for (const [sequence, role, value] of [
      [1, "user", safePrompt],
      [2, "agent", safeResponse]
    ]) {
      const turnId = stableId("turn", `${run.id}:${sequence}:${value}`);
      const turn = await this.#createImmutable(
        "turns",
        {
          id: turnId,
          project_id: projectId,
          run_id: run.id,
          sequence,
          role,
          content: value,
          agent: role === "agent" ? "synthetic-chat" : "user",
          model: role === "agent" ? "synthetic-deterministic" : "",
          author_id: this.config.localAdmin,
          classification: "synthetic",
          status: "completed",
          fact_status: "confirmed",
          usage: {
            input_tokens: role === "user" ? estimateTokens(value) : 0,
            output_tokens: role === "agent" ? estimateTokens(value) : 0,
            cost_usd: 0
          }
        },
        "turn"
      );
      const archivePath = await this.turnArchive.writeTurn({
        projectId,
        run,
        turn
      });
      if (!turn.archive_path) {
        await this.store.update("turns", turn.id, { archive_path: archivePath });
      }
    }
    const contextPack = await this.compileContext({
      projectId,
      query: objective,
      acceptanceCriteria
    });
    const campaign = await this.createCampaign({
      projectId,
      contextPackId: contextPack.id,
      objective,
      acceptanceCriteria
    });
    const campaignStatus = autoRun
      ? await this.runCampaign(campaign.id)
      : await this.campaignStatus(campaign.id);
    await this.events.publish("sandbox.response_completed", {
      project_id: projectId,
      run_id: run.id,
      context_pack_id: contextPack.id,
      campaign_id: campaign.id,
      auto_run: autoRun
    });
    return {
      run,
      data_object: object,
      memory_units: memoryUnits,
      context_pack: contextPack,
      campaign: campaignStatus
    };
  }

  async deriveMemory(dataObject) {
    if (dataObject.synthetic !== true) {
      throw new Error("Sandbox memory derivation accepts synthetic data only");
    }
    const units = [];
    for (const [index, line] of String(dataObject.content)
      .split(/\r?\n/)
      .entries()) {
      const match = line.match(
        /^(FACT|PREFERENCE|DECISION|EVIDENCE|SUMMARY):\s*(.+)$/i
      );
      if (!match) continue;
      const kind = normalizeKind(match[1]);
      const content = match[2].trim();
      const id = stableId(
        "mun",
        `${dataObject.id}:${index}:${kind}:${content}`
      );
      const unit = await this.#createImmutable(
        "memory_units",
        {
          id,
          project_id: dataObject.project_id,
          data_object_id: dataObject.id,
          source_id: dataObject.source_id,
          layer: dataObject.layer,
          kind,
          content,
          content_hash: hash(content),
          version: 1,
          confidence: 1,
          synthetic: true,
          sources: [dataObject.id]
        },
        "mun"
      );
      units.push(unit);
      await this.archive.write({
        projectId: dataObject.project_id,
        collection: "memory",
        id: unit.id,
        title: `${kind}: ${content.slice(0, 72)}`,
        body: content,
        attributes: {
          kind,
          data_object_id: dataObject.id,
          layer: dataObject.layer,
          version: unit.version,
          sources: unit.sources
        }
      });
    }
    return units;
  }

  async compileContext({
    projectId = this.config.defaultProjectId,
    query,
    acceptanceCriteria = [],
    initialUnits = 4
  }) {
    if (!query) throw new Error("query is required");
    const units = await this.store.list(
      "memory_units",
      (row) => row.project_id === projectId && row.synthetic === true
    );
    if (!units.length) throw new Error("No synthetic memory units are available");
    const requirements = [query, ...acceptanceCriteria].join(" ");
    const queryTokens = new Set(tokens(requirements));
    const ranked = units
      .map((unit) => {
        const unitTokens = tokens(unit.content);
        const relevance = unitTokens.filter((token) => queryTokens.has(token)).length;
        const kindWeight =
          { decision: 5, evidence: 4, fact: 3, preference: 2, summary: 1 }[
            unit.kind
          ] ?? 0;
        return { unit, score: relevance * 10 + kindWeight };
      })
      .sort(
        (a, b) =>
          b.score - a.score ||
          String(a.unit.id).localeCompare(String(b.unit.id))
      );
    const baselineContent = units.map((unit) => unit.content).join("\n");
    const baselineQuality = qualityScore(baselineContent, requirements);
    let selected = ranked.slice(0, Math.max(1, initialUnits));
    let content = selected.map(({ unit }) => unit.content).join("\n");
    let compiledQuality = qualityScore(content, requirements);
    let expansionRounds = 0;
    while (
      compiledQuality < baselineQuality &&
      selected.length < ranked.length &&
      expansionRounds < this.config.maxContextExpansionRounds
    ) {
      selected = ranked.slice(0, selected.length + 1);
      content = selected.map(({ unit }) => unit.content).join("\n");
      compiledQuality = qualityScore(content, requirements);
      expansionRounds += 1;
    }
    if (compiledQuality < baselineQuality) {
      selected = ranked;
      content = baselineContent;
      compiledQuality = baselineQuality;
    }
    const baselineTokens = estimateTokens(baselineContent);
    const compiledTokens = estimateTokens(content);
    const id = stableId(
      "ctx",
      `${projectId}:${query}:${acceptanceCriteria.join("|")}:${selected
        .map(({ unit }) => unit.id)
        .join(",")}`
    );
    const pack = await this.store.upsert(
      "context_packs",
      (row) => row.id === id,
      {
        id,
        project_id: projectId,
        query,
        acceptance_criteria: acceptanceCriteria,
        memory_unit_ids: selected.map(({ unit }) => unit.id),
        content,
        baseline_tokens: baselineTokens,
        compiled_tokens: compiledTokens,
        token_savings: baselineTokens - compiledTokens,
        savings_ratio: Number(
          ((baselineTokens - compiledTokens) / baselineTokens).toFixed(4)
        ),
        baseline_quality: baselineQuality,
        compiled_quality: compiledQuality,
        expansion_rounds: expansionRounds,
        status: "ready",
        synthetic: true,
        sources: selected.flatMap(({ unit }) => unit.sources)
      },
      "ctx"
    );
    const archivePath = await this.archive.write({
      projectId,
      collection: "context-packs",
      id: pack.id,
      title: `Context pack for ${query.slice(0, 80)}`,
      body: `${content}\n\n## Metrics\n\n- Baseline tokens: ${baselineTokens}\n- Compiled tokens: ${compiledTokens}\n- Baseline quality: ${baselineQuality}\n- Compiled quality: ${compiledQuality}\n- Expansion rounds: ${expansionRounds}`,
      attributes: {
        memory_unit_ids: pack.memory_unit_ids,
        baseline_tokens: baselineTokens,
        compiled_tokens: compiledTokens,
        baseline_quality: baselineQuality,
        compiled_quality: compiledQuality
      }
    });
    if (!pack.archive_path) {
      await this.store.update("context_packs", pack.id, { archive_path: archivePath });
    }
    await this.events.publish("sandbox.context_compiled", {
      project_id: projectId,
      context_pack_id: pack.id,
      baseline_tokens: baselineTokens,
      compiled_tokens: compiledTokens,
      baseline_quality: baselineQuality,
      compiled_quality: compiledQuality
    });
    return this.store.get("context_packs", pack.id);
  }

  async createCampaign({
    projectId = this.config.defaultProjectId,
    contextPackId,
    objective,
    acceptanceCriteria = [],
    budgetPoints = this.config.defaultCampaignBudgetPoints
  }) {
    const contextPack = await this.store.get("context_packs", contextPackId);
    if (!contextPack || contextPack.project_id !== projectId) {
      throw new Error("Context pack not found in the sandbox project");
    }
    const campaignId = stableId(
      "cmp",
      `${projectId}:${contextPackId}:${objective}:${acceptanceCriteria.join("|")}`
    );
    const workflowId = stableId("wfl", campaignId);
    await this.store.upsert(
      "workflows",
      (row) => row.id === workflowId,
      {
        id: workflowId,
        project_id: projectId,
        status: "decomposed",
        mode: "cooperative",
        pipeline: "delivery",
        max_cost_usd: 0,
        objective,
        acceptance_criteria: acceptanceCriteria,
        graph_node_count: STAGES.length,
        synthetic: true
      },
      "wfl"
    );
    const nodeIds = [];
    for (const [sequence, stage] of STAGES.entries()) {
      const nodeId = stableId("gn", `${workflowId}:${stage}`);
      nodeIds.push(nodeId);
      await this.store.upsert(
        "graph_nodes",
        (row) => row.id === nodeId,
        {
          id: nodeId,
          project_id: projectId,
          workflow_id: workflowId,
          key: stage,
          sequence,
          title: stage[0].toUpperCase() + stage.slice(1),
          kind: stage === "review" ? "review" : "delivery",
          agent: "synthetic-agent",
          model: "synthetic-deterministic",
          objective,
          acceptance_criteria: acceptanceCriteria,
          capabilities: [stage, "audit"],
          depends_on: sequence ? [nodeIds[sequence - 1]] : [],
          depth: sequence,
          status: "queued",
          max_cost_usd: 0,
          synthetic: true
        },
        "gn"
      );
      if (sequence) {
        const edgeId = stableId(
          "ge",
          `${workflowId}:${nodeIds[sequence - 1]}:${nodeId}`
        );
        await this.store.upsert(
          "graph_edges",
          (row) => row.id === edgeId,
          {
            id: edgeId,
            project_id: projectId,
            workflow_id: workflowId,
            from_node_id: nodeIds[sequence - 1],
            to_node_id: nodeId,
            kind: "depends_on"
          },
          "ge"
        );
      }
    }
    const campaign = await this.store.upsert(
      "improvement_campaigns",
      (row) => row.id === campaignId,
      {
        id: campaignId,
        project_id: projectId,
        context_pack_id: contextPackId,
        workflow_id: workflowId,
        objective,
        acceptance_criteria: acceptanceCriteria,
        budget_points: Number(budgetPoints),
        spent_points: 0,
        status: "ready",
        convergence_score: 0,
        checkpoint: "created",
        synthetic: true
      },
      "cmp"
    );
    await this.archive.write({
      projectId,
      collection: "campaigns",
      id: campaign.id,
      title: objective,
      body: `Campaign created with stages: ${STAGES.join(", ")}.`,
      attributes: {
        context_pack_id: contextPackId,
        workflow_id: workflowId,
        status: campaign.status,
        acceptance_criteria: acceptanceCriteria
      }
    });
    await this.events.publish("sandbox.campaign_created", campaign);
    return campaign;
  }

  async registerNode(input) {
    const projectId = input.project_id ?? this.config.defaultProjectId;
    const identity =
      input.id ??
      stableId(
        "node",
        `${projectId}:${input.owner}:${input.class}:${input.name}`
      );
    const node = await this.store.upsert(
      "compute_nodes",
      (row) => row.id === identity,
      {
        id: identity,
        project_id: projectId,
        owner: input.owner,
        name: input.name,
        class: input.class,
        cpu_cores: Number(input.cpu_cores ?? 2),
        gpu_units: Number(input.gpu_units ?? 0),
        ram_gb: Number(input.ram_gb ?? 4),
        capabilities: input.capabilities ?? ["synthetic"],
        trust_score: Number(input.trust_score ?? 1),
        status: input.status ?? "online",
        synthetic: true,
        behavior: input.behavior ?? "honest",
        executor: this.executor.kind,
        network_enabled: false,
        host_access: false
      },
      "node"
    );
    await this.events.publish("sandbox.node_registered", {
      project_id: projectId,
      node_id: node.id,
      class: node.class
    });
    return node;
  }

  async ensureDefaultNodes(projectId = this.config.defaultProjectId) {
    const definitions = [
      {
        owner: "developer",
        name: "Local CPU",
        class: "local",
        cpu_cores: 8,
        gpu_units: 0,
        ram_gb: 16
      },
      {
        owner: "example-company",
        name: "Tenant GPU",
        class: "tenant",
        cpu_cores: 16,
        gpu_units: 1,
        ram_gb: 64
      },
      {
        owner: "public-alice",
        name: "Public Worker A",
        class: "public",
        cpu_cores: 4,
        gpu_units: 1,
        ram_gb: 12
      },
      {
        owner: "public-malicious",
        name: "Public Worker M",
        class: "public",
        cpu_cores: 12,
        gpu_units: 2,
        ram_gb: 32,
        behavior: "malicious",
        trust_score: 0.2
      }
    ];
    const nodes = [];
    for (const definition of definitions) {
      nodes.push(
        await this.registerNode({ project_id: projectId, ...definition })
      );
    }
    return nodes;
  }

  async #createJob(campaign, graphNode, node, attempt = 1, retryOf = null) {
    const id = stableId(
      "cjob",
      `${campaign.id}:${graphNode.key}:${node.id}:${attempt}`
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
        attempt,
        retry_of: retryOf,
        payload_hash: hash(expectedPayload({ stage: graphNode.key }, campaign)),
        status: "queued",
        synthetic: true,
        network_enabled: false,
        host_access: false
      },
      "cjob"
    );
  }

  async executeJob(jobId) {
    const job = await this.store.get("compute_jobs", jobId);
    if (!job) throw new Error("Compute job not found");
    const existing = (
      await this.store.list("job_results", (row) => row.job_id === job.id)
    )[0];
    if (existing) return existing;
    const [node, campaign] = await Promise.all([
      this.store.get("compute_nodes", job.assigned_node_id),
      this.store.get("improvement_campaigns", job.campaign_id)
    ]);
    if (!node || !campaign) throw new Error("Job dependencies are missing");
    await this.store.update("compute_jobs", job.id, {
      status: "running",
      started_at: nowIso()
    });
    const payload = expectedPayload(job, campaign);
    const expected = this.executor.execute(payload);
    const output =
      node.behavior === "malicious"
        ? {
            ...expected,
            summary: "Fabricated output with unverifiable claims.",
            checks: ["claimed-pass-without-evidence"]
          }
        : expected;
    const resultId = stableId("jres", `${job.id}:${hash(stableJson(output))}`);
    const result = await this.#createImmutable(
      "job_results",
      {
        id: resultId,
        project_id: job.project_id,
        campaign_id: job.campaign_id,
        job_id: job.id,
        node_id: node.id,
        output,
        output_hash: hash(stableJson(output)),
        claimed_output_hash:
          node.behavior === "malicious"
            ? hash(stableJson(expected))
            : hash(stableJson(output)),
        cpu_seconds: Number((job.stage.length / node.cpu_cores).toFixed(3)),
        gpu_seconds: node.gpu_units ? Number((1 / node.gpu_units).toFixed(3)) : 0,
        status: "submitted",
        synthetic: true,
        executor: this.executor.kind,
        completed_at: nowIso()
      },
      "jres"
    );
    await this.store.update("compute_jobs", job.id, {
      status: "submitted",
      completed_at: nowIso(),
      result_id: result.id
    });
    await this.events.publish("sandbox.job_submitted", {
      project_id: job.project_id,
      job_id: job.id,
      result_id: result.id,
      node_id: node.id
    });
    return result;
  }

  async verifyResult(resultId) {
    const result = await this.store.get("job_results", resultId);
    if (!result) throw new Error("Job result not found");
    const existing = (
      await this.store.list("verifications", (row) => row.result_id === result.id)
    )[0];
    if (existing) return existing;
    const [job, campaign, nodes] = await Promise.all([
      this.store.get("compute_jobs", result.job_id),
      this.store.get("improvement_campaigns", result.campaign_id),
      this.store.list(
        "compute_nodes",
        (row) =>
          row.project_id === result.project_id &&
          row.behavior === "honest" &&
          row.id !== result.node_id
      )
    ]);
    const verifier = nodes.sort((a, b) => b.trust_score - a.trust_score)[0];
    if (!job || !campaign || !verifier) {
      throw new Error("Independent verifier is unavailable");
    }
    const expected = this.executor.execute(expectedPayload(job, campaign));
    const expectedHash = hash(stableJson(expected));
    const reproducible = expectedHash === result.output_hash;
    const claimMatches = result.claimed_output_hash === result.output_hash;
    const passed = reproducible && claimMatches;
    const quality = passed ? 1 : 0;
    const novelty = passed ? Number((0.6 + job.stage.length / 100).toFixed(3)) : 0;
    const verificationId = stableId(
      "ver",
      `${result.id}:${verifier.id}:${expectedHash}`
    );
    const verification = await this.#createImmutable(
      "verifications",
      {
        id: verificationId,
        project_id: result.project_id,
        campaign_id: result.campaign_id,
        result_id: result.id,
        verifier_node_id: verifier.id,
        passed,
        reproducible,
        claim_matches: claimMatches,
        expected_hash: expectedHash,
        quality,
        novelty,
        reasons: passed
          ? ["deterministic output reproduced", "claim matches output"]
          : [
              reproducible
                ? "output reproduced"
                : "output differs from deterministic reference",
              claimMatches ? "claim matches output" : "claimed hash is false"
            ],
        synthetic: true
      },
      "ver"
    );
    await this.store.update("job_results", result.id, {
      status: passed ? "accepted" : "rejected",
      verification_id: verification.id
    });
    await this.store.update("compute_jobs", job.id, {
      status: passed ? "verified" : "rejected",
      verification_id: verification.id
    });
    if (passed) {
      await this.#rewardAcceptedResult({
        result,
        job,
        verification,
        nodeId: result.node_id
      });
    }
    await this.events.publish("sandbox.result_verified", {
      project_id: result.project_id,
      result_id: result.id,
      passed,
      node_id: result.node_id
    });
    return verification;
  }

  async #rewardAcceptedResult({ result, job, verification, nodeId }) {
    const contributionId = stableId("ctr", `${result.id}:${verification.id}`);
    const points = Math.round(
      verification.quality * 50 +
        verification.novelty * 25 +
        Math.max(0, 25 - result.cpu_seconds * 5 - result.gpu_seconds * 2)
    );
    const contribution = await this.#createImmutable(
      "contributions",
      {
        id: contributionId,
        project_id: result.project_id,
        campaign_id: result.campaign_id,
        job_id: job.id,
        result_id: result.id,
        node_id: nodeId,
        quality: verification.quality,
        novelty: verification.novelty,
        cpu_seconds: result.cpu_seconds,
        gpu_seconds: result.gpu_seconds,
        accepted: true,
        points,
        synthetic: true
      },
      "ctr"
    );
    const eventId = stableId("rew", contribution.id);
    const accountId = stableId("rac", `${result.project_id}:${nodeId}`);
    let awardedPoints = points;
    if (typeof this.store.transaction === "function") {
      awardedPoints = await this.store.transaction((state) => {
        const existingEvent = state.reward_events.find(
          (row) => row.id === eventId
        );
        if (existingEvent) return Number(existingEvent.amount ?? 0);
        const campaign = state.improvement_campaigns.find(
          (row) => row.id === result.campaign_id
        );
        const spent = state.reward_events
          .filter((row) => row.campaign_id === result.campaign_id)
          .reduce((sum, row) => sum + Number(row.amount ?? 0), 0);
        const remaining = Math.max(
          0,
          Number(campaign?.budget_points ?? 0) - spent
        );
        const settledPoints = Math.min(points, remaining);
        state.contributions = state.contributions.map((row) =>
          row.id === contribution.id
            ? {
                ...row,
                points: settledPoints,
                reward_event_id: settledPoints > 0 ? eventId : null,
                reward_status:
                  settledPoints > 0 ? "settled" : "budget_exhausted",
                updated_at: nowIso()
              }
            : row
        );
        if (settledPoints <= 0) return 0;
        state.reward_events.push({
          id: eventId,
          project_id: result.project_id,
          campaign_id: result.campaign_id,
          contribution_id: contribution.id,
          account_id: accountId,
          node_id: nodeId,
          asset: "sandbox-points",
          amount: settledPoints,
          status: "settled",
          synthetic: true,
          immutable: true,
          created_at: nowIso(),
          updated_at: nowIso()
        });
        const account = state.reward_accounts.find((row) => row.id === accountId);
        if (account) {
          account.balance = Number(account.balance ?? 0) + settledPoints;
          account.updated_at = nowIso();
        } else {
          state.reward_accounts.push({
            id: accountId,
            project_id: result.project_id,
            node_id: nodeId,
            asset: "sandbox-points",
            balance: settledPoints,
            transferable: false,
            monetary_value: 0,
            synthetic: true,
            created_at: nowIso(),
            updated_at: nowIso()
          });
        }
        return settledPoints;
      });
    }
    return { contribution, points: awardedPoints };
  }

  async runCampaign(campaignId) {
    let campaign = await this.store.get("improvement_campaigns", campaignId);
    if (!campaign) throw new Error("Improvement campaign not found");
    const nodes = await this.ensureDefaultNodes(campaign.project_id);
    await this.store.update("improvement_campaigns", campaign.id, {
      status: "running",
      checkpoint: "distributing",
      started_at: nowIso()
    });
    const graphNodes = (
      await this.store.list(
        "graph_nodes",
        (row) => row.workflow_id === campaign.workflow_id
      )
    ).sort((a, b) => a.sequence - b.sequence);
    const verifications = [];
    const rejected = [];
    for (const [index, graphNode] of graphNodes.entries()) {
      const node = nodes[index % nodes.length];
      const job = await this.#createJob(campaign, graphNode, node);
      const result = await this.executeJob(job.id);
      const verification = await this.verifyResult(result.id);
      verifications.push(verification);
      if (!verification.passed) {
        rejected.push({ job, result, verification });
        const retryNode = nodes.find(
          (candidate) =>
            candidate.behavior === "honest" && candidate.id !== node.id
        );
        const retry = await this.#createJob(
          campaign,
          graphNode,
          retryNode,
          2,
          job.id
        );
        const retryResult = await this.executeJob(retry.id);
        verifications.push(await this.verifyResult(retryResult.id));
      }
      await this.store.update("graph_nodes", graphNode.id, {
        status: "delivered",
        completed_at: nowIso()
      });
    }
    const accepted = verifications.filter((row) => row.passed);
    const convergence =
      accepted.length === graphNodes.length
        ? Number(
            (
              accepted.reduce((sum, row) => sum + row.quality, 0) /
              graphNodes.length
            ).toFixed(4)
          )
        : 0;
    const rewardEvents = await this.store.list(
      "reward_events",
      (row) => row.campaign_id === campaign.id
    );
    const spentPoints = rewardEvents.reduce(
      (sum, row) => sum + Number(row.amount ?? 0),
      0
    );
    campaign = await this.store.update("improvement_campaigns", campaign.id, {
      status: "awaiting_satisfaction",
      checkpoint: "converged",
      convergence_score: convergence,
      spent_points: spentPoints,
      rejected_results: rejected.map(({ result }) => result.id),
      awaiting_satisfaction_at: nowIso()
    });
    await this.store.update("workflows", campaign.workflow_id, {
      status: "delivered"
    });
    await this.events.publish("sandbox.campaign_converged", {
      project_id: campaign.project_id,
      campaign_id: campaign.id,
      convergence_score: convergence,
      rejected_results: rejected.length,
      spent_points: spentPoints
    });
    return this.campaignStatus(campaign.id);
  }

  async decideSatisfaction(campaignId, { decision, reason = "", criteria = [] }) {
    const campaign = await this.store.get(
      "improvement_campaigns",
      campaignId
    );
    if (!campaign) throw new Error("Improvement campaign not found");
    if (!["accept", "reopen", "elevate"].includes(decision)) {
      throw new Error("decision must be accept, reopen or elevate");
    }
    const id = stableId(
      "sat",
      `${campaignId}:${decision}:${reason}:${criteria.join("|")}`
    );
    const record = await this.#createImmutable(
      "satisfaction_decisions",
      {
        id,
        project_id: campaign.project_id,
        campaign_id: campaign.id,
        decision,
        reason,
        criteria,
        decided_by: this.config.localAdmin,
        synthetic: true
      },
      "sat"
    );
    await this.archive.write({
      projectId: campaign.project_id,
      collection: "satisfaction",
      id: record.id,
      title: `${decision}: ${campaign.objective}`,
      body: `${reason || "No reason supplied."}\n\nCriteria:\n${criteria
        .map((item) => `- ${item}`)
        .join("\n")}`,
      attributes: {
        campaign_id: campaign.id,
        decision,
        criteria
      }
    });
    const patch =
      decision === "accept"
        ? { status: "delivered", checkpoint: "satisfied", delivered_at: nowIso() }
        : {
            status: "running",
            checkpoint: decision === "elevate" ? "criteria_elevated" : "reopened",
            acceptance_criteria:
              decision === "elevate"
                ? [...campaign.acceptance_criteria, ...criteria]
                : campaign.acceptance_criteria
          };
    await this.store.update("improvement_campaigns", campaign.id, {
      ...patch,
      last_satisfaction_decision_id: record.id
    });
    await this.events.publish("sandbox.satisfaction_decided", {
      project_id: campaign.project_id,
      campaign_id: campaign.id,
      decision
    });
    return {
      decision: record,
      campaign: await this.store.get("improvement_campaigns", campaign.id)
    };
  }

  async campaignStatus(campaignId) {
    const campaign = await this.store.get(
      "improvement_campaigns",
      campaignId
    );
    if (!campaign) throw new Error("Improvement campaign not found");
    const [
      workflow,
      contextPack,
      graphNodes,
      jobs,
      results,
      verifications,
      contributions,
      satisfaction,
      rewardEvents
    ] =
      await Promise.all([
        this.store.get("workflows", campaign.workflow_id),
        this.store.get("context_packs", campaign.context_pack_id),
        this.store.list(
          "graph_nodes",
          (row) => row.workflow_id === campaign.workflow_id
        ),
        this.store.list("compute_jobs", (row) => row.campaign_id === campaign.id),
        this.store.list("job_results", (row) => row.campaign_id === campaign.id),
        this.store.list(
          "verifications",
          (row) => row.campaign_id === campaign.id
        ),
        this.store.list(
          "contributions",
          (row) => row.campaign_id === campaign.id
        ),
        this.store.list(
          "satisfaction_decisions",
          (row) => row.campaign_id === campaign.id
        ),
        this.store.list(
          "reward_events",
          (row) => row.campaign_id === campaign.id
        )
      ]);
    const memoryUnits = await this.store.list(
      "memory_units",
      (row) => contextPack?.memory_unit_ids?.includes(row.id)
    );
    return {
      campaign,
      workflow,
      context_pack: contextPack,
      memory_units: memoryUnits,
      graph_nodes: graphNodes.sort((a, b) => a.sequence - b.sequence),
      jobs,
      results,
      verifications,
      contributions,
      satisfaction_decisions: satisfaction,
      reward_events: rewardEvents
    };
  }

  async catalog(projectId = this.config.defaultProjectId) {
    const [sources, objects, memory, contexts] = await Promise.all([
      this.store.list("data_sources", (row) => row.project_id === projectId),
      this.store.list("data_objects", (row) => row.project_id === projectId),
      this.store.list("memory_units", (row) => row.project_id === projectId),
      this.store.list("context_packs", (row) => row.project_id === projectId)
    ]);
    return {
      project_id: projectId,
      layers: Object.fromEntries(
        LAYERS.map((layer) => [
          layer,
          objects.filter((row) => row.layer === layer)
        ])
      ),
      sources,
      memory_units: memory,
      context_packs: contexts
    };
  }

  async promoteDataObject(objectId, targetLayer) {
    if (!LAYERS.includes(targetLayer)) {
      throw new Error(`Unknown catalog layer: ${targetLayer}`);
    }
    const source = await this.store.get("data_objects", objectId);
    if (!source || source.synthetic !== true) {
      throw new Error("Only synthetic sandbox data can be promoted");
    }
    if (LAYERS.indexOf(targetLayer) < LAYERS.indexOf(source.layer)) {
      throw new Error("Data promotion cannot move to a more private layer");
    }
    if (targetLayer === source.layer) return source;
    const promotedId = stableId(
      "dobj",
      `${source.id}:promoted:${targetLayer}:${source.content_hash}`
    );
    const promoted = await this.#createImmutable(
      "data_objects",
      {
        ...source,
        id: promotedId,
        layer: targetLayer,
        promoted_from_id: source.id,
        published: targetLayer === "global",
        created_at: nowIso(),
        updated_at: nowIso()
      },
      "dobj"
    );
    await this.archive.write({
      projectId: source.project_id,
      collection: "data-objects",
      id: promoted.id,
      title: `Promoted synthetic ${source.media_type} to ${targetLayer}`,
      body: promoted.content,
      attributes: {
        layer: targetLayer,
        promoted_from_id: source.id,
        content_hash: source.content_hash
      }
    });
    await this.events.publish("sandbox.data_promoted", {
      project_id: source.project_id,
      data_object_id: promoted.id,
      promoted_from_id: source.id,
      target_layer: targetLayer
    });
    return promoted;
  }

  async rewards(projectId = this.config.defaultProjectId) {
    const [accounts, events] = await Promise.all([
      this.store.list("reward_accounts", (row) => row.project_id === projectId),
      this.store.list("reward_events", (row) => row.project_id === projectId)
    ]);
    return {
      project_id: projectId,
      asset: "sandbox-points",
      transferable: false,
      monetary_value: 0,
      accounts,
      events,
      stages: this.rewardStages.describe(events)
    };
  }

  async overview(projectId = this.config.defaultProjectId) {
    const [
      project,
      sources,
      objects,
      memoryUnits,
      contextPacks,
      campaigns,
      graphNodes,
      computeNodes,
      jobs,
      results,
      verifications,
      contributions,
      rewardSnapshot,
      activity
    ] = await Promise.all([
      this.store.get("projects", projectId),
      this.store.list("data_sources", (row) => row.project_id === projectId),
      this.store.list("data_objects", (row) => row.project_id === projectId),
      this.store.list("memory_units", (row) => row.project_id === projectId),
      this.store.list("context_packs", (row) => row.project_id === projectId),
      this.store.list(
        "improvement_campaigns",
        (row) => row.project_id === projectId
      ),
      this.store.list("graph_nodes", (row) => row.project_id === projectId),
      this.store.list("compute_nodes", (row) => row.project_id === projectId),
      this.store.list("compute_jobs", (row) => row.project_id === projectId),
      this.store.list("job_results", (row) => row.project_id === projectId),
      this.store.list("verifications", (row) => row.project_id === projectId),
      this.store.list("contributions", (row) => row.project_id === projectId),
      this.rewards(projectId),
      this.#activityFeed(projectId)
    ]);
    const latestContextPack = [...contextPacks].sort((a, b) =>
      String(b.updated_at ?? b.created_at).localeCompare(
        String(a.updated_at ?? a.created_at)
      )
    )[0];
    const totalPoints = rewardSnapshot.accounts.reduce(
      (sum, account) => sum + Number(account.balance ?? 0),
      0
    );
    return {
      project,
      profile: {
        name: "SharedBrain 2.0",
        mode: "synthetic-sandbox",
        synthetic_only: true,
        network_enabled: false,
        sandbox_root: this.config.sandboxRoot
      },
      metrics: {
        sources: sources.length,
        data_objects: objects.length,
        memory_units: memoryUnits.length,
        context_packs: contextPacks.length,
        campaigns: campaigns.length,
        active_campaigns: campaigns.filter((row) =>
          ["ready", "running", "awaiting_satisfaction"].includes(row.status)
        ).length,
        compute_nodes: computeNodes.length,
        online_nodes: computeNodes.filter((row) => row.status === "online")
          .length,
        jobs: jobs.length,
        accepted_results: results.filter((row) => row.status === "accepted")
          .length,
        rejected_results: results.filter((row) => row.status === "rejected")
          .length,
        total_points: totalPoints,
        baseline_tokens: Number(latestContextPack?.baseline_tokens ?? 0),
        compiled_tokens: Number(latestContextPack?.compiled_tokens ?? 0),
        token_savings: Number(latestContextPack?.token_savings ?? 0),
        savings_ratio: Number(latestContextPack?.savings_ratio ?? 0),
        baseline_quality: Number(latestContextPack?.baseline_quality ?? 0),
        compiled_quality: Number(latestContextPack?.compiled_quality ?? 0)
      },
      sources,
      data_objects: objects,
      memory_units: memoryUnits,
      context_packs: contextPacks,
      campaigns,
      graph_nodes: graphNodes,
      compute_nodes: computeNodes,
      jobs,
      results,
      verifications,
      contributions,
      rewards: rewardSnapshot,
      activity
    };
  }

  async #activityFeed(projectId) {
    let content = "";
    try {
      content = await fs.readFile(this.config.eventsPath, "utf8");
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    return content
      .split(/\r?\n/)
      .filter(Boolean)
      .flatMap((line) => {
        try {
          return [JSON.parse(line)];
        } catch {
          return [];
        }
      })
      .filter((event) => {
        const payloadProject =
          event.payload?.project_id ?? event.payload?.campaign?.project_id;
        return !payloadProject || payloadProject === projectId;
      })
      .slice(-100)
      .reverse()
      .map((event) => ({
        id: event.id,
        type: event.type,
        created_at: event.created_at,
        summary: this.#eventSummary(event),
        payload: event.payload
      }));
  }

  #eventSummary(event) {
    const payload = event.payload ?? {};
    const identifiers = [
      payload.campaign_id,
      payload.context_pack_id,
      payload.job_id,
      payload.result_id,
      payload.node_id,
      payload.scenario_id,
      payload.run_id
    ].filter(Boolean);
    return identifiers.length
      ? `${event.type}: ${identifiers.join(" · ")}`
      : event.type;
  }

  async runDemo() {
    const scenario = await this.generateScenario();
    const context = await this.compileContext({
      projectId: scenario.project_id,
      query: scenario.objective,
      acceptanceCriteria: scenario.acceptance_criteria
    });
    const campaign = await this.createCampaign({
      projectId: scenario.project_id,
      contextPackId: context.id,
      objective: scenario.objective,
      acceptanceCriteria: scenario.acceptance_criteria
    });
    const status = await this.runCampaign(campaign.id);
    const satisfaction = await this.decideSatisfaction(campaign.id, {
      decision: "accept",
      reason: "Synthetic acceptance criteria and verification passed."
    });
    return {
      scenario: {
        id: scenario.id,
        sources: scenario.sources.length,
        data_objects: scenario.data_objects.length,
        memory_units: scenario.memory_units.length
      },
      context_pack: context,
      campaign: satisfaction.campaign,
      network: {
        nodes: (await this.store.list("compute_nodes")).length,
        jobs: status.jobs.length,
        results: status.results.length,
        rejected_results: status.results.filter(
          (row) => row.status === "rejected"
        ).length
      },
      rewards: await this.rewards(scenario.project_id),
      trace: await this.campaignStatus(campaign.id)
    };
  }
}
