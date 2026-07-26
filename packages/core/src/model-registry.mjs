import { priceForModel } from "./pricing.mjs";

const DEFAULT_MODELS = [
  {
    id: "brain-fast",
    provider: "deepseek",
    upstream_model: "deepseek-v4-flash",
    capabilities: ["classify", "plan", "organize", "review"],
    route: "openai-compatible",
    base_url: "https://api.deepseek.com",
    credential_provider: "deepseek",
    enabled: true
  },
  {
    id: "brain-deep",
    provider: "deepseek",
    upstream_model: "deepseek-v4-pro",
    capabilities: ["research", "plan", "review", "recovery"],
    route: "openai-compatible",
    base_url: "https://api.deepseek.com",
    credential_provider: "deepseek",
    enabled: true
  },
  {
    id: "brain-code",
    provider: "openai",
    upstream_model: process.env.SHAREDBRAIN_BRAIN_CODE_MODEL ?? "gpt-5.4",
    capabilities: ["code", "tests", "integrate"],
    route: "codex-app-server",
    credential_provider: "litellm",
    enabled: true
  }
];

export class ModelRegistry {
  constructor(store, config) {
    this.store = store;
    this.config = config;
  }

  async ensureDefaults() {
    const rows = [];
    for (const model of DEFAULT_MODELS) {
      const price = priceForModel(model.id);
      rows.push(
        await this.store.upsert(
          "model_registry",
          (row) => row.id === model.id,
          {
            ...model,
            input_usd_per_million:
              price?.input_usd_per_million ?? null,
            output_usd_per_million:
              price?.output_usd_per_million ?? null,
            priced: Boolean(price)
          },
          "mdl"
        )
      );
    }
    return rows;
  }

  async list({ projectId } = {}) {
    await this.ensureDefaults();
    const rows = await this.store.list("model_registry");
    return rows.filter(
      (row) =>
        !projectId ||
        !Array.isArray(row.allowed_projects) ||
        row.allowed_projects.length === 0 ||
        row.allowed_projects.includes(projectId)
    );
  }

  async resolve(modelId, { projectId, capability } = {}) {
    const rows = await this.list({ projectId });
    const model = rows.find((row) => row.id === modelId);
    if (!model || model.enabled === false) {
      throw Object.assign(new Error(`Model ${modelId} is unavailable`), {
        blocked: true
      });
    }
    if (
      capability &&
      Array.isArray(model.capabilities) &&
      !model.capabilities.includes(capability)
    ) {
      throw Object.assign(
        new Error(`Model ${modelId} lacks capability ${capability}`),
        { blocked: true }
      );
    }
    if (
      !Number(model.input_usd_per_million) ||
      !Number(model.output_usd_per_million)
    ) {
      throw Object.assign(
        new Error(`Model ${modelId} has no measurable conservative price`),
        { blocked: true }
      );
    }
    return model;
  }

  cost(model, usage) {
    const inputTokens = Number(
      usage?.input_tokens ?? usage?.prompt_tokens ?? 0
    );
    const outputTokens = Number(
      usage?.output_tokens ?? usage?.completion_tokens ?? 0
    );
    return {
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      cost_usd:
        (inputTokens * Number(model.input_usd_per_million) +
          outputTokens * Number(model.output_usd_per_million)) /
        1_000_000
    };
  }
}
