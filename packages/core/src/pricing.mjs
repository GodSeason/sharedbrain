const MODEL_PRICES = Object.freeze({
  "brain-fast": {
    provider: "deepseek",
    upstream_model: "deepseek-v4-flash",
    input_usd_per_million: 0.14,
    output_usd_per_million: 0.28
  },
  "brain-deep": {
    provider: "deepseek",
    upstream_model: "deepseek-v4-pro",
    input_usd_per_million: 0.435,
    output_usd_per_million: 0.87
  }
});

export function priceForModel(model, env = process.env) {
  if (MODEL_PRICES[model]) return MODEL_PRICES[model];
  if (model === "brain-code") {
    const input = Number(env.SHAREDBRAIN_BRAIN_CODE_INPUT_USD_PER_M ?? 0);
    const output = Number(env.SHAREDBRAIN_BRAIN_CODE_OUTPUT_USD_PER_M ?? 0);
    if (input > 0 && output > 0) {
      return {
        provider: "openai",
        upstream_model: env.SHAREDBRAIN_BRAIN_CODE_MODEL ?? "gpt-5.4",
        input_usd_per_million: input,
        output_usd_per_million: output
      };
    }
  }
  return null;
}

export function calculateCost(model, usage, env = process.env) {
  const price = priceForModel(model, env);
  if (!price) return null;
  const inputTokens = Number(
    usage?.input_tokens ?? usage?.prompt_tokens ?? 0
  );
  const outputTokens = Number(
    usage?.output_tokens ?? usage?.completion_tokens ?? 0
  );
  return {
    ...price,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    cost_usd:
      (inputTokens * price.input_usd_per_million +
        outputTokens * price.output_usd_per_million) /
      1_000_000
  };
}
