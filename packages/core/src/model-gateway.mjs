import { priceForModel } from "./pricing.mjs";

export class ModelGateway {
  constructor(config, credentials, registry) {
    this.config = config;
    this.credentials = credentials;
    this.registry =
      registry ??
      {
        resolve: async (model) => {
          const price = priceForModel(model);
          if (!price) throw new Error(`No conservative price configured for model ${model}`);
          return {
            id: model,
            provider: price.provider,
            upstream_model: price.upstream_model,
            input_usd_per_million: price.input_usd_per_million,
            output_usd_per_million: price.output_usd_per_million,
            base_url: "https://api.deepseek.com",
            credential_provider: "deepseek",
            route: "openai-compatible"
          };
        },
        cost: (registered, usage) => {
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
              (inputTokens * registered.input_usd_per_million +
                outputTokens * registered.output_usd_per_million) /
              1_000_000
          };
        }
      };
  }

  async complete({
    model,
    messages,
    maxTokens = 4096,
    temperature = 0,
    userId,
    projectId,
    capability
  }) {
    const registered = await this.registry.resolve(model, {
      projectId,
      capability
    });
    const useLiteLlm =
      Boolean(this.config.liteLlmApiKey) &&
      (registered.route === "litellm" ||
        Boolean(process.env.DEEPSEEK_API_KEY));
    const baseUrl = useLiteLlm
      ? this.config.liteLlmBaseUrl
      : registered.base_url;
    const apiKey = useLiteLlm
      ? this.config.liteLlmApiKey
      : await this.credentials.get(registered.credential_provider);
    const upstreamModel = useLiteLlm ? model : registered.upstream_model;
    if (!baseUrl || !upstreamModel) {
      throw new Error(`Model route is incomplete: ${model}`);
    }

    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model: upstreamModel,
        messages,
        max_tokens: maxTokens,
        temperature,
        stream: false,
        ...(registered.provider === "deepseek"
          ? {
              thinking: {
                type: ["research", "recovery"].includes(capability)
                  ? "enabled"
                  : "disabled"
              },
              reasoning_effort: ["research", "recovery"].includes(capability)
                ? "high"
                : "low"
            }
          : {}),
        ...(userId
          ? useLiteLlm
            ? { user: userId }
            : { user_id: userId }
          : {})
      })
    });
    const text = await response.text();
    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error(`Model gateway returned invalid JSON (${response.status})`);
    }
    if (!response.ok) {
      throw new Error(
        payload?.error?.message ?? `Model gateway HTTP ${response.status}`
      );
    }
    const usage = payload.usage ?? {};
    const priced = this.registry.cost(registered, usage);
    return {
      id: payload.id,
      model,
      upstream_model: payload.model ?? upstreamModel,
      content: payload.choices?.[0]?.message?.content ?? "",
      usage: {
        input_tokens: priced.input_tokens,
        output_tokens: priced.output_tokens,
        cost_usd: priced.cost_usd
      },
      raw_usage: usage
    };
  }

  async testProvider(provider) {
    if (provider !== "deepseek") throw new Error("Unsupported provider");
    const key = await this.credentials.get(provider);
    const response = await fetch("https://api.deepseek.com/models", {
      headers: { authorization: `Bearer ${key}` }
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(
        payload?.error?.message ?? `DeepSeek HTTP ${response.status}`
      );
    }
    return {
      ok: true,
      provider,
      models: (payload.data ?? []).map((model) => model.id)
    };
  }

  async liteLlmHealth() {
    if (!this.config.liteLlmApiKey) {
      return { configured: false, online: false };
    }
    try {
      const origin = new URL(this.config.liteLlmBaseUrl).origin;
      const response = await fetch(`${origin}/health/liveliness`, {
        headers: {
          authorization: `Bearer ${this.config.liteLlmApiKey}`
        },
        signal: AbortSignal.timeout(2500)
      });
      return {
        configured: true,
        online: response.ok,
        status: response.status
      };
    } catch (error) {
      return {
        configured: true,
        online: false,
        error: error.message
      };
    }
  }
}
