import { CodexAppServer } from "./codex-app-server.mjs";
import { createId } from "./ids.mjs";
import { redactSecrets } from "./redact.mjs";

function collectAgentText(events = []) {
  const deltas = [];
  let final = "";
  for (const event of events) {
    if (
      event.method === "item/agentMessage/delta" ||
      event.method === "item/agent_message/delta"
    ) {
      deltas.push(event.params?.delta ?? event.params?.text ?? "");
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

function collectUsage(events = []) {
  const update = [...events]
    .reverse()
    .find((event) => event.method === "thread/tokenUsage/updated");
  const total = update?.params?.tokenUsage?.total;
  return {
    input_tokens: Number(total?.inputTokens ?? 0),
    output_tokens: Number(total?.outputTokens ?? 0),
    cost_usd: 0
  };
}

const CHAT_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    answer: { type: "string" },
    context_used: { type: "array", items: { type: "string" } },
    evidence: { type: "array", items: { type: "string" } },
    next_actions: { type: "array", items: { type: "string" } },
    campaign_seed: {
      type: "object",
      properties: {
        objective: { type: "string" },
        specialists: { type: "array", items: { type: "string" } },
        checkpoints: { type: "array", items: { type: "string" } }
      }
    },
    risk_flags: { type: "array", items: { type: "string" } }
  },
  required: [
    "answer",
    "context_used",
    "evidence",
    "next_actions",
    "campaign_seed",
    "risk_flags"
  ]
};

function extractJsonObject(text) {
  const raw = String(text ?? "").trim();
  if (!raw) return null;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? raw;
  try {
    return JSON.parse(candidate);
  } catch {}
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(candidate.slice(start, end + 1));
    } catch {}
  }
  return null;
}

function stringList(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => redactSecrets(String(item ?? "").replace(/\s+/g, " ").trim()))
    .filter(Boolean)
    .slice(0, 12);
}

function normalizeStructuredResponse(content) {
  const raw = redactSecrets(String(content ?? "").trim());
  const parsed = extractJsonObject(raw);
  if (!parsed || typeof parsed !== "object") {
    return {
      answer: raw,
      context_used: [],
      evidence: [],
      next_actions: [],
      campaign_seed: { objective: "", specialists: [], checkpoints: [] },
      risk_flags: [],
      source_format: "text"
    };
  }
  return {
    answer: redactSecrets(String(parsed.answer ?? raw).trim()),
    context_used: stringList(parsed.context_used),
    evidence: stringList(parsed.evidence),
    next_actions: stringList(parsed.next_actions),
    campaign_seed: {
      objective: redactSecrets(String(parsed.campaign_seed?.objective ?? "").trim()),
      specialists: stringList(parsed.campaign_seed?.specialists),
      checkpoints: stringList(parsed.campaign_seed?.checkpoints)
    },
    risk_flags: stringList(parsed.risk_flags),
    source_format: "structured-json"
  };
}

function messageFromTurn(turn, run = {}) {
  const role = turn.role === "agent" ? "assistant" : turn.role;
  return {
    id: turn.id,
    session_id: run.external_session_id ?? turn.external_session_id ?? "",
    run_id: turn.run_id,
    role,
    content: turn.content,
    created_at: turn.created_at ?? run.completed_at ?? run.created_at ?? "",
    context_pack_id: run.context_pack_id ?? "",
    delivery_id: run.context_delivery_id ?? "",
    campaign_id: run.campaign_id ?? "",
    model: turn.model || run.model || "",
    source: run.capture_source ?? turn.capture_source ?? "sharedbrain-chat",
    structured_response: turn.structured_response ?? run.structured_response ?? null
  };
}

function buildPrompt({
  message,
  contextPack,
  acceptanceCriteria = []
}) {
  const criteria = acceptanceCriteria.length
    ? acceptanceCriteria.map((criterion) => `- ${criterion}`).join("\n")
    : "- responder com clareza\n- preservar limites de privacidade\n- indicar próximos passos quando fizer sentido";
  return `Você é o Chat principal do SharedBrain.

Responda somente no chat. Não edite arquivos, não execute comandos, não altere permissões, não faça pagamentos e não delete dados.
Use apenas o contexto autorizado abaixo e deixe qualquer execução real para campanhas/worktrees com aprovação humana.

Quando o runtime suportar, responda como JSON com os campos: answer, context_used, evidence, next_actions, campaign_seed { objective, specialists, checkpoints }, risk_flags.
Se o runtime nao respeitar JSON, responda em texto normal; o SharedBrain normaliza a resposta.

PROJECT_ID: sharedbrain
CONTEXT_PACK_ID: ${contextPack.id}
TOKENS_BASELINE: ${contextPack.baseline_tokens}
TOKENS_COMPILADOS: ${contextPack.compiled_tokens}
TOKENS_EVITADOS: ${contextPack.token_savings}

CRITÉRIOS:
${criteria}

CONTEXTO AUTORIZADO:
${contextPack.content || "(sem conteúdo relevante disponível)"}

PEDIDO DO USUÁRIO:
${message}
`;
}

function normalizeProvider(value) {
  return String(value ?? "none").trim().toLowerCase() || "none";
}

function providerLabel(provider) {
  return ({
    none: "Nenhum modelo conectado",
    "moe-router": "MOE Auto conectado",
    "cloud-model": "Modelo cloud conectado",
    "local-model": "Modelo local conectado",
    "codex-local": "Codex local conectado pelo usuário",
    "openai-compatible": "Modelo OpenAI-compatible conectado",
    test: "Runner de teste conectado"
  })[provider] ?? provider;
}

function safeModel(provider, model) {
  if (model) return String(model);
  if (provider === "moe-router") return "auto-router";
  if (provider === "codex-local") return "codex-local";
  return "";
}

export class CodexLocalChatRunner {
  constructor(config) {
    this.config = config;
  }

  async complete({ prompt, cwd }) {
    if (!this.config.codexCommand) {
      throw new Error(
        "Codex local não encontrado. Configure SHAREDBRAIN_CODEX_COMMAND ou instale/abra o Codex Desktop."
      );
    }
    const codex = new CodexAppServer({
      command: this.config.codexCommand,
      commandPrefix: this.config.codexCommandPrefix ?? [],
      cwd,
      model: this.config.defaultModel,
      approvalPolicy: "never",
      sandbox: "read-only",
      turnTimeoutMs: this.config.chatTurnTimeoutMs
    });
    try {
      const output = await codex.runTurn({
        prompt,
        cwd,
        model: this.config.defaultModel
      });
      return {
        content:
          collectAgentText(output.events) ||
          "Codex local concluiu sem mensagem visível.",
        thread_id: output.threadId,
        turn_id: output.turnId,
        model: this.config.defaultModel,
        usage: collectUsage(output.events)
      };
    } finally {
      await codex.stop();
    }
  }
}

export class OpenAICompatibleChatRunner {
  constructor(config, settings, secret) {
    this.config = config;
    this.settings = settings;
    this.secret = secret;
  }

  async complete({ prompt }) {
    const apiKey =
      this.secret ||
      process.env[this.settings.api_key_env || this.config.chatApiKeyEnv || "OPENAI_API_KEY"];
    if (!apiKey) {
      throw new Error(
        `Chave do modelo não conectada. Informe um segredo transitório ou defina ${this.settings.api_key_env || this.config.chatApiKeyEnv || "OPENAI_API_KEY"}.`
      );
    }
    const baseUrl = String(this.settings.base_url || this.config.chatBaseUrl || "").replace(/\/$/, "");
    const model = String(this.settings.model || this.config.defaultModel || "");
    if (!baseUrl || !model) {
      throw new Error("Modelo OpenAI-compatible incompleto. Configure base_url e model.");
    }
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: prompt }],
        temperature: 0,
        response_format: { type: "json_object" },
        stream: false
      }),
      signal: AbortSignal.timeout(this.config.chatTurnTimeoutMs)
    });
    const text = await response.text();
    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error(`Modelo conectado retornou JSON inválido (${response.status}).`);
    }
    if (!response.ok) {
      throw new Error(
        payload?.error?.message ?? `Modelo conectado retornou HTTP ${response.status}.`
      );
    }
    const usage = payload.usage ?? {};
    return {
      content: payload.choices?.[0]?.message?.content ?? "",
      model,
      thread_id: payload.id ?? "",
      turn_id: "",
      usage: {
        input_tokens: Number(usage.input_tokens ?? usage.prompt_tokens ?? 0),
        output_tokens: Number(usage.output_tokens ?? usage.completion_tokens ?? 0),
        cost_usd: 0
      }
    };
  }
}

function formatBytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return "";
  return `${Math.round((value / 1024 ** 3) * 10) / 10} GB`;
}

function localModelFailureMessage(raw, model) {
  const text = String(raw ?? "");
  const allocation = text.match(/(?:CPU_REPACK\s+)?buffer of size\s+(\d+)/i) ??
    text.match(/failed to allocate .*?(\d{8,})/i);
  const isMemoryFailure =
    /CPU_REPACK|failed to allocate|unable to allocate|out of memory|insufficient memory/i.test(text);
  if (!isMemoryFailure) return "";
  const allocationLabel = allocation?.[1] ? ` O runtime tentou alocar ${formatBytes(allocation[1])}.` : "";
  const modelLabel = model ? ` (${model})` : "";
  const detail = text.replace(/\s+/g, " ").slice(0, 420);
  return [
    `Modelo local${modelLabel} nao coube na RAM deste no.${allocationLabel}`,
    "Use um modelo menor para este PC (Gemma 3 1B, Llama 3.2 1B/3B ou Qwen3 4B Q4), reduza o contexto para 4k, ou rode modelos VL/7B/24B apenas em no com mais RAM/VRAM.",
    `Detalhe tecnico: ${detail}`
  ].join(" ");
}

export class LocalModelChatRunner {
  constructor(config, settings) {
    this.config = config;
    this.settings = settings;
  }

  async complete({ prompt }) {
    const endpoint = String(this.settings.endpoint || this.settings.base_url || "http://127.0.0.1:11434")
      .replace(/\/$/, "");
    const model = String(this.settings.model || this.settings.runtime_model || "").trim();
    const runtime = String(this.settings.runtime || "ollama").trim().toLowerCase();
    const contextTokens = Math.max(1024, Number(this.settings.context_tokens ?? 4096));
    if (!model) throw new Error("Modelo local incompleto. Instale ou selecione um modelo em Modelos.");

    if (runtime === "ollama") {
      const response = await fetch(`${endpoint}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: prompt }],
          format: CHAT_RESPONSE_SCHEMA,
          stream: false,
          options: {
            num_ctx: contextTokens,
            temperature: 0
          }
        }),
        signal: AbortSignal.timeout(this.config.chatTurnTimeoutMs)
      });
      const text = await response.text();
      let payload;
      try {
        payload = JSON.parse(text);
      } catch {
        if (!response.ok) {
          throw new Error(
            localModelFailureMessage(text, model) ||
              `Modelo local retornou HTTP ${response.status}: ${text.slice(0, 300)}`
          );
        }
        throw new Error(`Modelo local retornou JSON invalido (${response.status}).`);
      }
      if (!response.ok) {
        const errorText = typeof payload?.error === "string"
          ? payload.error
          : payload?.error?.message ?? text;
        throw new Error(
          localModelFailureMessage(errorText, model) ||
            errorText ||
            `Modelo local retornou HTTP ${response.status}.`
        );
      }
      return {
        content: payload.message?.content ?? payload.response ?? "",
        model,
        thread_id: payload.created_at ?? "",
        turn_id: "",
        usage: {
          input_tokens: Number(payload.prompt_eval_count ?? 0),
          output_tokens: Number(payload.eval_count ?? 0),
          cost_usd: 0
        }
      };
    }

    const response = await fetch(`${endpoint}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: prompt }],
        temperature: 0,
        response_format: { type: "json_object" },
        stream: false
      }),
      signal: AbortSignal.timeout(this.config.chatTurnTimeoutMs)
    });
    const text = await response.text();
    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      if (!response.ok) {
        throw new Error(
          localModelFailureMessage(text, model) ||
            `Servidor local retornou HTTP ${response.status}: ${text.slice(0, 300)}`
        );
      }
      throw new Error(`Servidor local OpenAI-compatible retornou JSON invalido (${response.status}).`);
    }
    if (!response.ok) {
      const errorText = typeof payload?.error === "string"
        ? payload.error
        : payload?.error?.message ?? text;
      throw new Error(
        localModelFailureMessage(errorText, model) ||
          errorText ||
          `Servidor local retornou HTTP ${response.status}.`
      );
    }
    const usage = payload.usage ?? {};
    return {
      content: payload.choices?.[0]?.message?.content ?? "",
      model,
      thread_id: payload.id ?? "",
      turn_id: "",
      usage: {
        input_tokens: Number(usage.input_tokens ?? usage.prompt_tokens ?? 0),
        output_tokens: Number(usage.output_tokens ?? usage.completion_tokens ?? 0),
        cost_usd: 0
      }
    };
  }
}

class MissingChatRunner {
  async complete() {
    throw new Error(
      "Nenhum modelo conectado ao SharedBrain. Conecte Codex local ou um modelo OpenAI-compatible antes de enviar mensagens."
    );
  }
}

export class ChatService {
  constructor({
    config,
    store,
    events,
    contextEngine,
    solutionFactory,
    runner,
    moe
  }) {
    this.config = config;
    this.store = store;
    this.events = events;
    this.contextEngine = contextEngine;
    this.solutionFactory = solutionFactory;
    this.runner = runner;
    this.moe = moe;
    this.transientSecrets = new Map();
  }

  async #settings() {
    const stored = (
      await this.store.list(
        "operational_profiles",
        (row) =>
          row.project_id === this.config.defaultProjectId &&
          row.kind === "chat-engine" &&
          row.id === "op_chat_engine_sharedbrain"
      )
    )[0];
    const provider = normalizeProvider(stored?.provider ?? this.config.chatProvider);
    return {
      id: "op_chat_engine_sharedbrain",
      project_id: this.config.defaultProjectId,
      kind: "chat-engine",
      provider,
      model: safeModel(provider, stored?.model ?? this.config.defaultModel),
      base_url: stored?.base_url ?? this.config.chatBaseUrl ?? "",
      api_key_env: stored?.api_key_env ?? this.config.chatApiKeyEnv ?? "OPENAI_API_KEY",
      cloud_provider: stored?.cloud_provider ?? "",
      secret_ref: stored?.secret_ref ?? "",
      runtime: stored?.runtime ?? "",
      model_id: stored?.model_id ?? "",
      quantization: stored?.quantization ?? "",
      context_tokens: Number(stored?.context_tokens ?? 0),
      endpoint: stored?.endpoint ?? stored?.base_url ?? "",
      installed_path: stored?.installed_path ?? "",
      status: stored?.status ?? (provider === "none" ? "not_configured" : "configured")
    };
  }

  #runnerFor(settings) {
    if (this.runner) return this.runner;
    if (settings.provider === "codex-local") return new CodexLocalChatRunner({
      ...this.config,
      defaultModel: settings.model || this.config.defaultModel
    });
    if (settings.provider === "openai-compatible") {
      return new OpenAICompatibleChatRunner(
        this.config,
        settings,
        this.transientSecrets.get(settings.id)
      );
    }
    if (settings.provider === "moe-router" || settings.provider === "cloud-model") {
      if (this.moe?.complete) {
        return {
          complete: (input) => this.moe.complete({ ...input, settings })
        };
      }
      return new MissingChatRunner();
    }
    if (settings.provider === "local-model") {
      return new LocalModelChatRunner(this.config, settings);
    }
    return new MissingChatRunner();
  }

  async #connected(settings) {
    if (this.runner) return true;
    if (settings.provider === "codex-local") return Boolean(this.config.codexCommand);
    if (settings.provider === "openai-compatible") {
      return Boolean(
        settings.base_url &&
          settings.model &&
          (this.transientSecrets.has(settings.id) || process.env[settings.api_key_env])
      );
    }
    if (settings.provider === "local-model") {
      return Boolean(
        settings.model &&
          (settings.endpoint || settings.base_url) &&
          !["not_configured", "runtime_missing", "manual_required", "error"].includes(settings.status)
      );
    }
    if (settings.provider === "moe-router" || settings.provider === "cloud-model") {
      return Boolean(await this.moe?.connected?.(settings));
    }
    return false;
  }

  async status() {
    const settings = await this.#settings();
    const connected = await this.#connected(settings);
    return {
      project_id: this.config.defaultProjectId,
      provider: this.runner ? "test" : settings.provider,
      model: this.runner ? "deterministic-test-runner" : settings.model,
      base_url: this.runner ? "" : settings.base_url,
      api_key_env: this.runner ? "" : settings.api_key_env,
      cloud_provider: this.runner ? "" : settings.cloud_provider,
      secret_ref: this.runner ? "" : settings.secret_ref,
      runtime: this.runner ? "" : settings.runtime,
      model_id: this.runner ? "" : settings.model_id,
      quantization: this.runner ? "" : settings.quantization,
      context_tokens: this.runner ? 0 : settings.context_tokens,
      endpoint: this.runner ? "" : settings.endpoint,
      installed_path: this.runner ? "" : settings.installed_path,
      connected,
      needs_setup: !connected,
      label: providerLabel(this.runner ? "test" : settings.provider),
      status: connected ? "connected" : "needs_setup",
      secret_persisted: false,
      connectors: [
        {
          provider: "moe-router",
          label: "MOE Auto",
          description: "Router do SharedBrain escolhe Qwen, GLM, DeepSeek ou local por tarefa, custo, latencia e privacidade."
        },
        {
          provider: "cloud-model",
          label: "Modelo cloud",
          description: "Usa BYOK protegido por DPAPI/Windows Credential Manager; segredo nao entra no state."
        },
        {
          provider: "local-model",
          label: "Modelo local",
          description: "Roda no seu PC via Ollama, llama.cpp ou runtime local compatível. Sem chave/API externa."
        },
        {
          provider: "openai-compatible",
          label: "Modelo OpenAI-compatible",
          description: "Use OpenAI, LiteLLM, OpenRouter ou outro endpoint compatível sem persistir chave no state."
        },
        {
          provider: "codex-local",
          label: "Codex local",
          description: "Usa Codex local somente quando o usuário escolher esse conector."
        }
      ]
    };
  }

  async configure(input = {}) {
    const provider = normalizeProvider(input.provider);
    if (!["none", "moe-router", "cloud-model", "codex-local", "openai-compatible", "local-model"].includes(provider)) {
      throw new Error("Unsupported chat provider");
    }
    const id = "op_chat_engine_sharedbrain";
    const apiKeyEnv = provider === "local-model"
      ? ""
      : redactSecrets(String(input.api_key_env ?? "OPENAI_API_KEY").trim() || "OPENAI_API_KEY");
    const row = await this.store.upsert(
      "operational_profiles",
      (existing) => existing.id === id,
      {
        id,
        project_id: this.config.defaultProjectId,
        kind: "chat-engine",
        provider,
        model: redactSecrets(String(input.model ?? "").trim()),
        base_url: redactSecrets(String(input.base_url ?? "").trim()).replace(/\/$/, ""),
        api_key_env: apiKeyEnv,
        cloud_provider: redactSecrets(String(input.cloud_provider ?? "").trim()),
        secret_ref: redactSecrets(String(input.secret_ref ?? "").trim()),
        runtime: redactSecrets(String(input.runtime ?? "").trim()),
        model_id: redactSecrets(String(input.model_id ?? "").trim()),
        quantization: redactSecrets(String(input.quantization ?? "").trim()),
        context_tokens: Number(input.context_tokens ?? 0),
        endpoint: redactSecrets(String(input.endpoint ?? input.base_url ?? "").trim()).replace(/\/$/, ""),
        installed_path: redactSecrets(String(input.installed_path ?? "").trim()),
        status: provider === "none" ? "not_configured" : "configured",
        secret_persisted: false,
        local_only: provider === "local-model" || provider === "codex-local"
      },
      "op"
    );
    const transient = String(input.transient_api_key ?? "").trim();
    if (transient) this.transientSecrets.set(id, transient);
    else this.transientSecrets.delete(id);
    await this.events.publish("live.chat_engine_configured", {
      project_id: this.config.defaultProjectId,
      provider,
      model: row.model,
      secret_persisted: false
    });
    return this.status();
  }

  async history({
    project_id: projectId = this.config.defaultProjectId,
    session_id: sessionId = "",
    limit = 80
  } = {}) {
    if (projectId !== this.config.defaultProjectId) {
      throw new Error(`Immutable project_id must be ${this.config.defaultProjectId}`);
    }
    const runs = await this.store.list(
      "runs",
      (row) =>
        row.project_id === projectId &&
        row.capture_source === "sharedbrain-chat" &&
        (!sessionId || row.external_session_id === sessionId)
    );
    const byRun = new Map(runs.map((run) => [run.id, run]));
    const turns = await this.store.list(
      "turns",
      (row) => byRun.has(row.run_id) && row.capture_source === "sharedbrain-chat"
    );
    const messages = turns
      .map((turn) => messageFromTurn(turn, byRun.get(turn.run_id)))
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
      .slice(-Math.max(1, Number(limit)));
    const sessions = [...new Set(runs.map((run) => run.external_session_id).filter(Boolean))]
      .map((id) => ({
        id,
        message_count: messages.filter((message) => message.session_id === id).length
      }));
    return {
      project_id: projectId,
      session_id: sessionId,
      sessions,
      messages
    };
  }

  async turn(input = {}) {
    const projectId = input.project_id ?? this.config.defaultProjectId;
    if (projectId !== this.config.defaultProjectId) {
      throw new Error(`Immutable project_id must be ${this.config.defaultProjectId}`);
    }
    if (input.authorized !== true) {
      throw new Error("Chat turn requires explicit authorization");
    }
    const message = redactSecrets(String(input.message ?? "").trim());
    if (!message) throw new Error("message is required");
    const settings = await this.#settings();
    const runner = this.#runnerFor(settings);
    const status = await this.status();
    if (!status.connected) {
      throw new Error(
        "Nenhum modelo conectado ao SharedBrain. Conecte seu modelo preferido antes de enviar mensagens."
      );
    }
    const sessionId = String(input.session_id ?? "").trim() || createId("chat");
    const acceptanceCriteria = Array.isArray(input.acceptance_criteria)
      ? input.acceptance_criteria.map((criterion) => redactSecrets(String(criterion)))
      : [];
    const prepared = await this.contextEngine.prepareConversation({
      projectId,
      authorized: true,
      query: message,
      application: "sharedbrain-chat",
      externalSessionId: sessionId,
      acceptanceCriteria
    });
    const prompt = buildPrompt({
      message,
      contextPack: prepared.context_pack,
      acceptanceCriteria
    });
    const completion = await runner.complete({
      prompt,
      message,
      sessionId,
      contextPack: prepared.context_pack,
      cwd: this.config.workspaceRoot
    });
    const structuredResponse = normalizeStructuredResponse(completion.content);
    const response = redactSecrets(String(structuredResponse.answer ?? "").trim());
    if (!response) throw new Error("Modelo conectado retornou uma resposta vazia");
    const ingested = await this.contextEngine.ingestAuthorizedResponse({
      projectId,
      authorized: true,
      prompt: message,
      response,
      application: "sharedbrain-chat",
      externalSessionId: sessionId,
      sources: [
        prepared.context_pack.id,
        prepared.delivery.id,
        completion.route_plan?.provider ?? settings.provider,
        completion.thread_id,
        completion.turn_id
      ].filter(Boolean)
    });
    const campaign = await this.solutionFactory.createCampaign({
      projectId,
      contextPackId: prepared.context_pack.id,
      objective: message,
      acceptanceCriteria
    });
    const updatedRun = await this.store.update("runs", ingested.run.id, {
      model: completion.model ?? settings.model ?? "sharedbrain-chat",
      provider: completion.provider ?? settings.provider,
      structured_response: structuredResponse,
      route_plan: completion.route_plan ?? null,
      expert_runs: completion.expert_runs ?? [],
      context_export_id: completion.context_export?.id ?? "",
      context_export: completion.context_export
        ? {
            id: completion.context_export.id,
            mode: completion.context_export.mode,
            file_count: completion.context_export.file_count,
            tokens_estimate: completion.context_export.tokens_estimate,
            content_hash: completion.context_export.content_hash,
            redaction_status: completion.context_export.redaction_status
          }
        : null,
      provider_usage: completion.provider_usage ?? completion.usage ?? {},
      model_invocation_id: completion.model_invocation_id ?? "",
      context_pack_id: prepared.context_pack.id,
      context_delivery_id: prepared.delivery.id,
      campaign_id: campaign.id,
      codex_thread_id: completion.thread_id ?? "",
      codex_turn_id: completion.turn_id ?? ""
    });
    const turns = await this.store.list(
      "turns",
      (row) => row.run_id === updatedRun.id
    );
    const assistantTurn = turns.find((turn) => turn.role === "agent");
    if (assistantTurn) {
      await this.store.update("turns", assistantTurn.id, {
        usage: completion.provider_usage ?? completion.usage ?? assistantTurn.usage ?? {},
        model: completion.model ?? settings.model ?? "sharedbrain-chat",
        structured_response: structuredResponse
      });
    }
    const refreshedTurns = await this.store.list(
      "turns",
      (row) => row.run_id === updatedRun.id
    );
    await this.events.publish("live.chat_turn_completed", {
      project_id: projectId,
      session_id: sessionId,
      run_id: updatedRun.id,
      context_pack_id: prepared.context_pack.id,
      delivery_id: prepared.delivery.id,
      campaign_id: campaign.id
    });
    const userTurn = refreshedTurns.find((turn) => turn.role === "user");
    const finalAssistantTurn = refreshedTurns.find((turn) => turn.role === "agent");
    return {
      session_id: sessionId,
      run: updatedRun,
      user_message: userTurn ? messageFromTurn(userTurn, updatedRun) : null,
      assistant_message: finalAssistantTurn
        ? messageFromTurn(finalAssistantTurn, updatedRun)
        : null,
      structured_response: structuredResponse,
      route_plan: completion.route_plan ?? null,
      expert_runs: completion.expert_runs ?? [],
      context_export: completion.context_export
        ? {
            id: completion.context_export.id,
            mode: completion.context_export.mode,
            file_count: completion.context_export.file_count,
            tokens_estimate: completion.context_export.tokens_estimate,
            content_hash: completion.context_export.content_hash,
            redaction_status: completion.context_export.redaction_status,
            files: completion.context_export.files ?? []
          }
        : null,
      provider_usage: completion.provider_usage ?? completion.usage ?? {},
      context_pack: prepared.context_pack,
      delivery: prepared.delivery,
      campaign,
      campaign_status: await this.solutionFactory.status(campaign.id)
    };
  }
}
