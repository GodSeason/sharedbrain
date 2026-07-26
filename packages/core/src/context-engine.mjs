import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { MarkdownArchive } from "./markdown-archive.mjs";
import { nowIso } from "./ids.mjs";
import { redactSecrets } from "./redact.mjs";

const KINDS = new Set(["fact", "preference", "decision", "evidence", "summary"]);
const LAYERS = new Set(["device", "tenant", "global"]);
const STOPWORDS = new Set([
  "a", "as", "com", "da", "das", "de", "do", "dos", "e", "em", "o", "os",
  "para", "por", "que", "the", "with", "from", "uma", "um"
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

function estimateTokens(value) {
  return Math.max(1, Math.ceil(String(value).length / 4));
}

function words(value) {
  return [
    ...new Set(
      String(value)
        .toLocaleLowerCase("pt-BR")
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .split(/[^a-z0-9_]+/)
        .filter((word) => word.length > 2 && !STOPWORDS.has(word))
    )
  ];
}

function quality(content, requirements) {
  const required = words(requirements);
  if (!required.length) return 1;
  const present = new Set(words(content));
  return Number(
    (required.filter((word) => present.has(word)).length / required.length).toFixed(4)
  );
}

function clamp(value, minimum = 0, maximum = 1) {
  return Math.max(minimum, Math.min(maximum, Number(value)));
}

function uuidOrNull(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    String(value)
  )
    ? String(value)
    : null;
}

function memoryWeight(unit, queryWords, now) {
  const present = words(unit.content);
  const relevance = present.filter((word) => queryWords.has(word)).length;
  const kindWeight = {
    decision: 6,
    evidence: 5,
    fact: 4,
    preference: 3,
    summary: 2
  }[unit.kind] ?? 1;
  const ageDays = Math.max(
    0,
    (now - new Date(unit.updated_at ?? unit.created_at ?? now).getTime()) / 86_400_000
  );
  const decay = unit.pinned === true ? 1 : Math.exp(-ageDays / 180);
  return relevance * 20 + kindWeight + clamp(unit.confidence ?? 1) * 2 + decay;
}

export class ContextEngine {
  constructor({ config, store, events, archive } = {}) {
    this.config = config;
    this.store = store;
    this.events = events;
    this.archive = archive ?? new MarkdownArchive(config);
  }

  async init() {
    await Promise.all([
      fs.mkdir(this.config.projectsPath, { recursive: true }),
      fs.mkdir(this.config.sharedPath, { recursive: true })
    ]);
    const definitions = [
      {
        id: "profile_user_local",
        scope: "user",
        scope_id: this.config.localAdmin,
        name: "Perfil pessoal"
      },
      {
        id: "profile_tenant_local",
        scope: "tenant",
        scope_id: "local",
        name: "Organização local"
      },
      {
        id: "profile_project_sharedbrain",
        scope: "project",
        scope_id: this.config.defaultProjectId,
        name: "Projeto SharedBrain"
      }
    ];
    for (const definition of definitions) {
      await this.store.upsert(
        "operational_profiles",
        (row) => row.id === definition.id,
        {
          ...definition,
          project_id: this.config.defaultProjectId,
          status: "active",
          preferences: {},
          policies: {
            raw_data_local_only: true,
            explicit_publish_required: true,
            controlled_forgetting: true
          }
        },
        "opr"
      );
    }
  }

  async #immutable(collection, row, prefix) {
    const existing = await this.store.get(collection, row.id);
    return existing ?? this.store.create(collection, row, prefix);
  }

  async ingestAuthorizedResponse({
    projectId = this.config.defaultProjectId,
    authorized,
    prompt,
    response,
    application = "authorized-chat",
    externalSessionId = "",
    sources = []
  }) {
    if (authorized !== true) {
      throw new Error("Visible chat ingestion requires explicit authorization");
    }
    if (!prompt || !response) throw new Error("prompt and response are required");
    await this.init();
    const safePrompt = redactSecrets(String(prompt));
    const safeResponse = redactSecrets(String(response));
    const key = `${projectId}:${application}:${externalSessionId}:${safePrompt}:${safeResponse}`;
    const source = await this.store.upsert(
      "data_sources",
      (row) => row.id === "source_authorized_chats",
      {
        id: "source_authorized_chats",
        project_id: projectId,
        name: "Conversas autorizadas",
        kind: "authorized-chat",
        layer: "device",
        status: "active",
        synthetic: false,
        local_only: true
      },
      "src"
    );
    const content = [
      `SUMMARY: ${safePrompt}`,
      `EVIDENCE: ${safeResponse}`,
      "DECISION: Refinar a resposta concluída em uma campanha auditável."
    ].join("\n");
    const objectId = stableId("dobj", key);
    const dataObject = await this.#immutable(
      "data_objects",
      {
        id: objectId,
        project_id: projectId,
        source_id: source.id,
        layer: "device",
        media_type: "text/markdown",
        content,
        content_hash: hash(content),
        immutable: true,
        published: false,
        local_only: true,
        synthetic: false,
        provenance: {
          application,
          external_session_id: externalSessionId,
          visible_to_user: true
        }
      },
      "dobj"
    );
    const runId = stableId("run", key);
    const run = await this.#immutable(
      "runs",
      {
        id: runId,
        project_id: projectId,
        status: "completed",
        agent: application,
        model: "externally-completed",
        author_id: uuidOrNull(this.config.localAdmin),
        local_author_id: this.config.localAdmin,
        prompt: safePrompt,
        classification: "internal",
        capture_source: application,
        external_session_id: externalSessionId,
        completed_at: nowIso()
      },
      "run"
    );
    for (const [sequence, role, value] of [
      [1, "user", safePrompt],
      [2, "agent", safeResponse]
    ]) {
      const turnId = stableId("turn", `${run.id}:${sequence}:${value}`);
      const turn = await this.#immutable(
        "turns",
        {
          id: turnId,
          project_id: projectId,
          run_id: run.id,
          sequence,
          role,
          content: value,
          agent: role === "agent" ? application : "user",
          model: role === "agent" ? "externally-completed" : "",
          author_id: uuidOrNull(this.config.localAdmin),
          local_author_id: this.config.localAdmin,
          classification: "internal",
          status: "completed",
          fact_status: role === "agent" ? "proposed" : "confirmed",
          sources,
          capture_source: application,
          external_session_id: externalSessionId,
          usage: {
            input_tokens: role === "user" ? estimateTokens(value) : 0,
            output_tokens: role === "agent" ? estimateTokens(value) : 0,
            cost_usd: 0
          }
        },
        "turn"
      );
      if (!turn.archive_path) {
        const archivePath = await this.archive.writeTurn({ projectId, run, turn });
        await this.store.update("turns", turn.id, { archive_path: archivePath });
      }
    }
    const memoryUnits = await this.deriveMemory(dataObject);
    await this.events.publish("live.response_ingested", {
      project_id: projectId,
      run_id: run.id,
      data_object_id: dataObject.id,
      memory_unit_ids: memoryUnits.map((row) => row.id)
    });
    return { source, data_object: dataObject, run, memory_units: memoryUnits };
  }

  async deriveMemory(dataObject) {
    const units = [];
    for (const [index, line] of String(dataObject.content).split(/\r?\n/).entries()) {
      const match = line.match(
        /^(FACT|PREFERENCE|DECISION|EVIDENCE|SUMMARY):\s*(.+)$/i
      );
      if (!match) continue;
      const kind = match[1].toLowerCase();
      if (!KINDS.has(kind)) continue;
      const content = redactSecrets(match[2].trim());
      const contentHash = hash(content);
      const duplicate = (
        await this.store.list(
          "memory_units",
          (row) =>
            row.project_id === dataObject.project_id &&
            row.content_hash === contentHash &&
            row.status !== "forgotten"
        )
      )[0];
      if (duplicate) {
        units.push(
          await this.store.update("memory_units", duplicate.id, {
            last_confirmed_at: nowIso(),
            source_count: Number(duplicate.source_count ?? 1) + 1,
            sources: [...new Set([...(duplicate.sources ?? []), dataObject.id])]
          })
        );
        continue;
      }
      const id = stableId("mun", `${dataObject.id}:${index}:${kind}:${contentHash}`);
      units.push(
        await this.#immutable(
          "memory_units",
          {
            id,
            project_id: dataObject.project_id,
            data_object_id: dataObject.id,
            data_source_id: dataObject.source_id,
            source_id: dataObject.source_id,
            layer: LAYERS.has(dataObject.layer) ? dataObject.layer : "device",
            kind,
            content,
            content_hash: contentHash,
            version: 1,
            confidence: 1,
            status: "active",
            pinned: kind === "decision",
            source_count: 1,
            sources: [dataObject.id],
            synthetic: false
          },
          "mun"
        )
      );
    }
    return units;
  }

  async compileContext({
    projectId = this.config.defaultProjectId,
    query,
    acceptanceCriteria = [],
    layers = ["device", "tenant", "global"],
    initialUnits = this.config.contextInitialUnits
  }) {
    if (!query) throw new Error("query is required");
    const allowedLayers = new Set(layers.filter((layer) => LAYERS.has(layer)));
    const units = await this.store.list(
      "memory_units",
      (row) =>
        row.project_id === projectId &&
        row.status !== "forgotten" &&
        allowedLayers.has(row.layer ?? "device")
    );
    if (!units.length) throw new Error("No authorized memory is available");
    const requirements = [query, ...acceptanceCriteria].join(" ");
    const queryWords = new Set(words(requirements));
    const now = Date.now();
    const ranked = units
      .map((unit) => ({ unit, score: memoryWeight(unit, queryWords, now) }))
      .sort(
        (a, b) =>
          b.score - a.score ||
          String(a.unit.id).localeCompare(String(b.unit.id))
      );
    const baselineContent = units.map((unit) => unit.content).join("\n");
    const baselineQuality = quality(baselineContent, requirements);
    let selected = ranked.slice(0, Math.max(1, initialUnits));
    let content = selected.map(({ unit }) => unit.content).join("\n");
    let compiledQuality = quality(content, requirements);
    let expansionRounds = 0;
    while (
      compiledQuality < baselineQuality &&
      selected.length < ranked.length &&
      expansionRounds < this.config.contextMaxExpansionRounds
    ) {
      selected = ranked.slice(0, selected.length + 1);
      content = selected.map(({ unit }) => unit.content).join("\n");
      compiledQuality = quality(content, requirements);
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
        query: redactSecrets(query),
        acceptance_criteria: acceptanceCriteria.map(redactSecrets),
        memory_unit_ids: selected.map(({ unit }) => unit.id),
        content,
        baseline_tokens: baselineTokens,
        compiled_tokens: compiledTokens,
        token_savings: Math.max(0, baselineTokens - compiledTokens),
        savings_ratio: Number(
          (Math.max(0, baselineTokens - compiledTokens) / baselineTokens).toFixed(4)
        ),
        baseline_quality: baselineQuality,
        compiled_quality: compiledQuality,
        expansion_rounds: expansionRounds,
        status: "ready",
        sources: selected.flatMap(({ unit }) => unit.sources ?? []),
        layers: [...allowedLayers],
        synthetic: false
      },
      "ctx"
    );
    await this.events.publish("live.context_compiled", {
      project_id: projectId,
      context_pack_id: pack.id,
      baseline_tokens: baselineTokens,
      compiled_tokens: compiledTokens,
      baseline_quality: baselineQuality,
      compiled_quality: compiledQuality
    });
    return this.store.get("context_packs", pack.id);
  }

  async prepareConversation({
    projectId = this.config.defaultProjectId,
    authorized,
    query,
    application = "mcp",
    externalSessionId = "",
    acceptanceCriteria = []
  }) {
    if (authorized !== true) {
      throw new Error("Context delivery requires explicit conversation authorization");
    }
    const contextPack = await this.compileContext({
      projectId,
      query,
      acceptanceCriteria
    });
    const id = stableId(
      "cdl",
      `${contextPack.id}:${application}:${externalSessionId || query}`
    );
    const delivery = await this.store.upsert(
      "context_deliveries",
      (row) => row.id === id,
      {
        id,
        project_id: projectId,
        context_pack_id: contextPack.id,
        application,
        external_session_id: externalSessionId,
        authorized: true,
        status: "prepared",
        token_budget: contextPack.compiled_tokens,
        local_only: true
      },
      "cdl"
    );
    await this.events.publish("live.context_prepared", {
      project_id: projectId,
      context_pack_id: contextPack.id,
      delivery_id: delivery.id,
      application
    });
    return { delivery, context_pack: contextPack };
  }

  async forgetMemory(memoryUnitId, { approved, reason = "" } = {}) {
    if (approved !== true) {
      throw new Error("Forgetting memory requires explicit human approval");
    }
    const unit = await this.store.get("memory_units", memoryUnitId);
    if (!unit) throw new Error("Memory unit not found");
    const event = await this.#immutable(
      "memory_policy_events",
      {
        id: stableId("mpe", `${memoryUnitId}:forget:${reason}`),
        project_id: unit.project_id,
        memory_unit_id: memoryUnitId,
        action: "forget",
        reason: redactSecrets(reason),
        approved_by: this.config.localAdmin,
        immutable: true
      },
      "mpe"
    );
    await this.store.update("memory_units", memoryUnitId, {
      status: "forgotten",
      forgotten_at: nowIso(),
      policy_event_id: event.id
    });
    return event;
  }
}
