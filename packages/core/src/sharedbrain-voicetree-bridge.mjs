import fs from "node:fs/promises";
import path from "node:path";

const MAX_PER_KIND = Object.freeze({
  source: 12,
  capture_session: 12,
  request: 18,
  data_object: 12,
  memory: 18,
  context: 10,
  task: 12,
  campaign: 10,
  agent: 16,
  block: 18,
  job: 20,
  checkpoint: 24,
  compute_node: 16,
  result: 16,
  verification: 16,
  receipt: 16,
  reward_block: 8
});

function safeText(value, fallback = "") {
  return String(value ?? fallback).replace(/\s+/g, " ").trim();
}

function shortId(value) {
  const text = String(value ?? "");
  return text.length > 14 ? `${text.slice(0, 10)}…` : text;
}

function latest(rows, limit = 20) {
  return [...rows]
    .sort((a, b) => String(b.updated_at ?? b.created_at ?? "").localeCompare(
      String(a.updated_at ?? a.created_at ?? "")
    ))
    .slice(0, limit);
}

function titleFor(value, fallback) {
  const text = safeText(value, fallback);
  return text.length > 72 ? `${text.slice(0, 69)}…` : text;
}

function statusFor(value, fallback = "ready") {
  return safeText(value, fallback).replaceAll("_", " ");
}

function nodeId(kind, id) {
  return `${kind}:${id}`;
}

export class SharedBrainVoiceTreeBridge {
  constructor(config, options = {}) {
    this.config = config;
    this.repoRoot = options.repoRoot ?? process.cwd();
    this.vendorRoot =
      options.vendorRoot ?? path.join(this.repoRoot, "third_party", "voicetree");
  }

  async vendorInfo() {
    const manifestPath = path.join(this.vendorRoot, "SHAREDBRAIN_VENDOR.json");
    const licensePath = path.join(this.vendorRoot, "LICENSE");
    try {
      const [manifestRaw] = await Promise.all([
        fs.readFile(manifestPath, "utf8"),
        fs.access(licensePath)
      ]);
      const manifest = JSON.parse(manifestRaw);
      return {
        available: true,
        mode: "vendored-bsl-local",
        path: this.vendorRoot,
        origin: manifest.origin,
        commit: manifest.commit,
        license: manifest.license,
        change_date: manifest.change_date,
        change_license: manifest.change_license,
        sharedbrain_only: true
      };
    } catch (error) {
      return {
        available: false,
        mode: "sharedbrain-native-fallback",
        path: this.vendorRoot,
        error: error.code === "ENOENT" ? "vendored graph reference not found" : error.message,
        sharedbrain_only: true
      };
    }
  }

  async build(input = {}) {
    const vendor = await this.vendorInfo();
    return this.#buildGraph({ ...input, vendor });
  }

  #buildGraph(input) {
    const projectId = this.config.defaultProjectId;
    const nodes = [];
    const edges = [];
    const byId = new Map();
    const laneByLevel = new Map();

    const addNode = (node) => {
      if (!node.id || byId.has(node.id)) return byId.get(node.id);
      const level = Number(node.level ?? 0);
      const lane = laneByLevel.get(level) ?? 0;
      laneByLevel.set(level, lane + 1);
      const positioned = {
        id: node.id,
        kind: node.kind,
        title: titleFor(node.title, node.kind),
        subtitle: titleFor(node.subtitle, ""),
        status: statusFor(node.status),
        detail: titleFor(node.detail, ""),
        project_id: projectId,
        source_ref: node.source_ref ?? "",
        level,
        lane,
        x: 34 + level * 188,
        y: 36 + lane * 92,
        width: 156,
        height: 64
      };
      nodes.push(positioned);
      byId.set(positioned.id, positioned);
      return positioned;
    };

    const addEdge = (from, to, kind, label = "") => {
      const source = byId.get(from);
      const target = byId.get(to);
      if (!source || !target) return;
      const id = `${kind}:${from}->${to}`;
      if (edges.some((edge) => edge.id === id)) return;
      edges.push({
        id,
        from,
        to,
        kind,
        label,
        x1: source.x + source.width,
        y1: source.y + source.height / 2,
        x2: target.x,
        y2: target.y + target.height / 2
      });
    };

    const root = addNode({
      id: "sharedbrain:core",
      kind: "core",
      title: "SharedBrain",
      subtitle: "UniBrain nativo",
      status: input.profile?.active ? "active" : "waiting",
      detail: "Projeto compartilhado e auditável",
      level: 0
    });
    const vendorNode = addNode({
      id: "runtime:unibrain",
      kind: "runtime",
      title: "UniBrain",
      subtitle: input.vendor.available ? "renderer próprio + referência dev" : "renderer próprio",
      status: "production",
      detail: input.vendor.available
        ? `BSL reference gated · ${shortId(input.vendor.commit)}`
        : input.vendor.error,
      source_ref: "docs/third-party-voicetree.md",
      level: 1
    });
    addEdge(root.id, vendorNode.id, "runtime", "renderiza");

    const allSources = [
      ...(input.dataSources ?? []).map((source) => ({ ...source, source_kind: "data" })),
      ...(input.captureSources ?? []).map((source) => ({ ...source, source_kind: "capture" }))
    ];
    for (const source of latest(allSources, MAX_PER_KIND.source)) {
      const sourceNode = addNode({
        id: nodeId("source", source.id ?? source.source ?? source.name),
        kind: "source",
        title: source.name ?? source.source_name ?? source.source ?? "Fonte",
        subtitle: source.kind ?? source.source_kind,
        status: source.status ?? "active",
        detail: source.root ?? source.last_error ?? "",
        level: 1
      });
      addEdge(root.id, sourceNode.id, "source", "autoriza");
    }

    for (const session of latest(input.captureSessions ?? [], MAX_PER_KIND.capture_session)) {
      const sessionNode = addNode({
        id: nodeId("session", session.id),
        kind: "capture_session",
        title: session.title || session.external_session_id || session.id,
        subtitle: session.source ?? "captura",
        status: session.status ?? "discovered",
        detail: session.cwd ?? session.source_path ?? "",
        level: 2
      });
      addEdge(nodeId("source", session.source), sessionNode.id, "capture", "sessão");
      addEdge(root.id, sessionNode.id, "capture", "observa");
    }

    for (const turn of latest(input.turns ?? [], MAX_PER_KIND.request)) {
      const turnNode = addNode({
        id: nodeId("turn", turn.id),
        kind: turn.role === "assistant" ? "response" : "request",
        title: turn.role === "assistant" ? "Resposta capturada" : "Requisição capturada",
        subtitle: turn.capture_source ?? turn.agent ?? turn.role,
        status: turn.status ?? "completed",
        detail: turn.content ?? turn.execution_summary ?? turn.id,
        source_ref: turn.archive_path ?? "",
        level: 3
      });
      if (turn.capture_session_id) {
        addEdge(nodeId("session", turn.capture_session_id), turnNode.id, "turn", turn.role);
      } else {
        addEdge(root.id, turnNode.id, "turn", turn.role);
      }
    }

    for (const object of latest(input.dataObjects ?? [], MAX_PER_KIND.data_object)) {
      const dataNode = addNode({
        id: nodeId("data", object.id),
        kind: "data_object",
        title: object.title ?? object.kind ?? "Objeto de dados",
        subtitle: object.layer ?? "device",
        status: object.status ?? "immutable",
        detail: object.summary ?? object.digest ?? object.id,
        source_ref: object.archive_path ?? object.source_path ?? "",
        level: 3
      });
      if (object.data_source_id) {
        addEdge(nodeId("source", object.data_source_id), dataNode.id, "data", "gera");
      } else {
        addEdge(root.id, dataNode.id, "data", "gera");
      }
    }

    for (const memory of latest(input.memoryUnits ?? [], MAX_PER_KIND.memory)) {
      const memoryNode = addNode({
        id: nodeId("memory", memory.id),
        kind: "memory",
        title: memory.kind ?? "memória",
        subtitle: memory.layer ?? "device",
        status: memory.fact_status ?? "versioned",
        detail: memory.content,
        level: 4
      });
      if (memory.data_object_id) addEdge(nodeId("data", memory.data_object_id), memoryNode.id, "memory", "deriva");
      else if (memory.data_source_id) addEdge(nodeId("source", memory.data_source_id), memoryNode.id, "memory", "deriva");
      else addEdge(root.id, memoryNode.id, "memory", "lembra");
    }

    for (const context of latest(input.contextPacks ?? [], MAX_PER_KIND.context)) {
      const contextNode = addNode({
        id: nodeId("context", context.id),
        kind: "context",
        title: "ContextPack",
        subtitle: `${Number(context.compiled_tokens ?? 0)} tokens · ${Number(context.token_savings ?? 0)} salvos`,
        status: context.status ?? "ready",
        detail: context.query ?? context.id,
        source_ref: context.archive_path ?? "",
        level: 5
      });
      for (const memoryId of (context.memory_unit_ids ?? []).slice(0, 12)) {
        addEdge(nodeId("memory", memoryId), contextNode.id, "context", "seleciona");
      }
      addEdge(root.id, contextNode.id, "context", "compila");
    }

    for (const task of latest(input.tasks ?? [], MAX_PER_KIND.task)) {
      const taskNode = addNode({
        id: nodeId("task", task.id),
        kind: "task",
        title: task.title ?? "Tarefa capturada",
        subtitle: task.automation ?? task.priority ?? "review",
        status: task.status ?? "review",
        detail: task.description ?? task.inference_reason ?? task.id,
        source_ref: task.source_path ?? "",
        level: 5
      });
      if (task.source_turn_id) addEdge(nodeId("turn", task.source_turn_id), taskNode.id, "task", "promove");
      else addEdge(root.id, taskNode.id, "task", "cria");
    }

    for (const campaign of latest(input.campaigns ?? [], MAX_PER_KIND.campaign)) {
      const campaignNode = addNode({
        id: nodeId("campaign", campaign.id),
        kind: "campaign",
        title: "ImprovementCampaign",
        subtitle: campaign.checkpoint ?? campaign.status,
        status: campaign.status ?? "ready",
        detail: campaign.objective ?? campaign.id,
        level: 6
      });
      if (campaign.context_pack_id) {
        addEdge(nodeId("context", campaign.context_pack_id), campaignNode.id, "campaign", "inicia");
      } else {
        addEdge(root.id, campaignNode.id, "campaign", "inicia");
      }
    }

    for (const agent of latest(input.campaignAgents ?? [], MAX_PER_KIND.agent)) {
      const agentNode = addNode({
        id: nodeId("agent", agent.id),
        kind: "agent",
        title: agent.specialty ?? agent.role ?? "Agente",
        subtitle: agent.role ?? "especialista",
        status: agent.status ?? "ready",
        detail: agent.campaign_id ?? "",
        level: 7
      });
      if (agent.campaign_id) addEdge(nodeId("campaign", agent.campaign_id), agentNode.id, "agent", "delega");
    }

    for (const graphNode of latest(input.graphNodes ?? [], MAX_PER_KIND.agent)) {
      const agentNode = addNode({
        id: nodeId("graph_node", graphNode.id),
        kind: "agent",
        title: graphNode.title ?? graphNode.key ?? "Nó de grafo",
        subtitle: graphNode.agent ?? graphNode.kind,
        status: graphNode.status ?? "queued",
        detail: graphNode.objective ?? graphNode.id,
        level: 7
      });
      if (graphNode.workflow_id) addEdge(root.id, agentNode.id, "graph", "coordena");
    }

    const blockIds = new Set();
    for (const job of latest(input.jobs ?? [], MAX_PER_KIND.job)) {
      const blockKey = job.campaign_id ?? job.context_pack_id ?? job.workflow_id ?? job.id;
      const blockId = nodeId("block", blockKey);
      if (!blockIds.has(blockId)) {
        blockIds.add(blockId);
        const blockNode = addNode({
          id: blockId,
          kind: "block",
          title: "Tarefa / bloco",
          subtitle: "ponto de encontro dos nós",
          status: "open",
          detail: blockKey,
          level: 8
        });
        if (job.campaign_id) addEdge(nodeId("campaign", job.campaign_id), blockNode.id, "block", "abre");
        if (job.context_pack_id) addEdge(nodeId("context", job.context_pack_id), blockNode.id, "block", "contextualiza");
        addEdge(root.id, blockNode.id, "block", "agenda");
      }
      const jobNode = addNode({
        id: nodeId("job", job.id),
        kind: "job",
        title: job.stage ?? "Job",
        subtitle: job.job_class ?? "cpu",
        status: job.status ?? "pending",
        detail: job.assigned_node_id ?? job.id,
        level: 9
      });
      addEdge(blockId, jobNode.id, "job", "distribui");
      if (job.graph_node_id) addEdge(nodeId("graph_node", job.graph_node_id), jobNode.id, "job", "executa");
    }

    for (const compute of latest(input.computeNodes ?? [], MAX_PER_KIND.compute_node)) {
      const computeNode = addNode({
        id: nodeId("compute", compute.id),
        kind: "compute_node",
        title: compute.name ?? "Nó compute",
        subtitle: `${compute.cpu_cores ?? 0} CPU · ${compute.gpu_units ?? 0} GPU · ${compute.ram_gb ?? 0} GB`,
        status: compute.status ?? "offline",
        detail: compute.kind === "core" ? "núcleo coordenador" : "participa via tarefas/blocos",
        level: 10
      });
      addEdge(root.id, computeNode.id, "compute_visibility", compute.kind ?? "worker");
    }

    for (const job of latest(input.jobs ?? [], MAX_PER_KIND.job)) {
      if (job.assigned_node_id) {
        addEdge(nodeId("job", job.id), nodeId("compute", job.assigned_node_id), "assignment", "atribuído");
      }
    }

    for (const checkpoint of latest(input.checkpoints ?? [], MAX_PER_KIND.checkpoint)) {
      const progress = Number(checkpoint.progress ?? 0);
      const checkpointNode = addNode({
        id: nodeId("checkpoint", checkpoint.id),
        kind: "checkpoint",
        title: `Checkpoint ${Number(checkpoint.seq ?? 0)}`,
        subtitle: `${Math.round(progress * 100)}% · ${checkpoint.stage ?? "job"}`,
        status: checkpoint.status ?? "running",
        detail: checkpoint.message ?? checkpoint.artifact_hash ?? checkpoint.id,
        level: 10
      });
      if (checkpoint.job_id) {
        addEdge(nodeId("job", checkpoint.job_id), checkpointNode.id, "checkpoint", "progride");
      }
      if (checkpoint.node_id) {
        addEdge(nodeId("compute", checkpoint.node_id), checkpointNode.id, "checkpoint_node", "reporta");
      }
    }

    for (const result of latest(input.results ?? [], MAX_PER_KIND.result)) {
      const resultNode = addNode({
        id: nodeId("result", result.id),
        kind: "result",
        title: "Resultado",
        subtitle: result.status ?? "accepted",
        status: result.status ?? "accepted",
        detail: result.output_hash ?? result.id,
        level: 11
      });
      if (result.job_id) addEdge(nodeId("job", result.job_id), resultNode.id, "result", "retorna");
    }

    for (const verification of latest(input.verifications ?? [], MAX_PER_KIND.verification)) {
      const verificationNode = addNode({
        id: nodeId("verification", verification.id),
        kind: "verification",
        title: verification.passed ? "Verificação aceita" : "Verificação rejeitada",
        subtitle: verification.reproducible ? "reproduzível" : "não reproduzível",
        status: verification.passed ? "accepted" : "rejected",
        detail: (verification.reasons ?? []).join(" · "),
        level: 12
      });
      if (verification.result_id) {
        addEdge(nodeId("result", verification.result_id), verificationNode.id, "verification", "valida");
      }
      if (verification.verifier_node_id) {
        addEdge(nodeId("compute", verification.verifier_node_id), verificationNode.id, "verification", "verifica");
      }
    }

    for (const receipt of latest(input.receipts ?? [], MAX_PER_KIND.receipt)) {
      const receiptNode = addNode({
        id: nodeId("receipt", receipt.id),
        kind: "receipt",
        title: "WorkReceipt",
        subtitle: receipt.status ?? "accepted",
        status: receipt.status ?? "accepted",
        detail: `útil ${Number(receipt.useful_score ?? 0).toFixed(2)}`,
        level: 13
      });
      if (receipt.job_id) addEdge(nodeId("job", receipt.job_id), receiptNode.id, "receipt", "emite");
      if (receipt.node_id) addEdge(nodeId("compute", receipt.node_id), receiptNode.id, "receipt", "prova");
    }

    for (const block of latest(input.rewardBlocks ?? [], MAX_PER_KIND.reward_block)) {
      const rewardNode = addNode({
        id: nodeId("reward_block", block.id),
        kind: "reward_block",
        title: `Bloco #${block.height ?? "?"}`,
        subtitle: `${block.useful_work_count ?? 0} recibos úteis`,
        status: "sealed",
        detail: block.block_hash ?? block.id,
        level: 14
      });
      for (const receiptId of (block.work_receipt_ids ?? []).slice(0, 10)) {
        addEdge(nodeId("receipt", receiptId), rewardNode.id, "reward", "agrega");
      }
    }

    return {
      project_id: projectId,
      engine: {
        name: "SharedBrain UniBrain",
        mode: input.vendor.available ? "unibrain-production" : "native-fallback",
        sharedbrain_only: true,
        vendor: input.vendor
      },
      nodes,
      edges,
      metrics: {
        nodes: nodes.length,
        edges: edges.length,
        sources: allSources.length,
        sessions: (input.captureSessions ?? []).length,
        requests: (input.turns ?? []).length,
        contexts: (input.contextPacks ?? []).length,
        blocks: blockIds.size,
        jobs: (input.jobs ?? []).length,
        checkpoints: (input.checkpoints ?? []).length,
        compute_nodes: (input.computeNodes ?? []).length
      }
    };
  }
}
