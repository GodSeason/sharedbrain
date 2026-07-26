import { redactSecrets } from "./redact.mjs";

export const CLOUD_MODEL_CATALOG = [
  {
    id: "qwen",
    label: "Qwen / DashScope",
    provider: "qwen",
    kind: "openai-compatible",
    default_base_url: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
    api_key_env: "DASHSCOPE_API_KEY",
    description:
      "Rota rápida para chat geral, UX, escrita, resumo e tarefas curtas com ContextPack.",
    roles: ["general_chat", "writing", "ux", "summary", "code_light"],
    default_model: "qwen3.6-flash",
    models: [
      {
        id: "qwen3.6-flash",
        label: "Qwen 3.6 Flash",
        role: "Chat geral e resposta rápida",
        context_max_tokens: 262144,
        recommended_for: "Chat principal, UX, escrita e síntese econômica"
      },
      {
        id: "qwen3.6-plus",
        label: "Qwen 3.6 Plus",
        role: "Qualidade maior para tarefas amplas",
        context_max_tokens: 262144,
        recommended_for: "Planos, documentação e código leve"
      },
      {
        id: "qwen3-coder-plus",
        label: "Qwen Coder Plus",
        role: "Código e revisão técnica",
        context_max_tokens: 131072,
        recommended_for: "IDE leve, snippets e explicação de código"
      }
    ],
    capabilities: {
      tool_calls: true,
      structured_output: true,
      streaming: true,
      repo_context: "medium"
    }
  },
  {
    id: "zai-glm",
    label: "GLM-5.2 / Z.AI",
    provider: "zai-glm",
    kind: "openai-compatible",
    default_base_url: "https://api.z.ai/api/paas/v4",
    coding_base_url: "https://api.z.ai/api/coding/paas/v4",
    api_key_env: "ZAI_API_KEY",
    description:
      "Rota de contexto massivo para IDE, refatoração cross-file, planejamento repo-scale e campanhas longas.",
    roles: ["repo_wide_ide", "long_context", "patch_planning", "critical_reasoning"],
    default_model: "glm-5.2",
    models: [
      {
        id: "glm-5.2",
        label: "GLM-5.2",
        role: "IDE repo-wide e contexto massivo",
        context_max_tokens: 1000000,
        recommended_for: "Arquitetura, refatoração cross-file e análise longa"
      }
    ],
    capabilities: {
      tool_calls: true,
      structured_output: true,
      streaming: true,
      repo_context: "large"
    }
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    provider: "deepseek",
    kind: "openai-compatible",
    default_base_url: "https://api.deepseek.com",
    api_key_env: "DEEPSEEK_API_KEY",
    description:
      "Rota econômica para raciocínio, JSON estruturado, tool calls, revisão crítica e fallback.",
    roles: ["critical_reasoning", "economical_tool_calling", "fallback", "json"],
    default_model: "deepseek-v4-flash",
    models: [
      {
        id: "deepseek-v4-flash",
        label: "DeepSeek V4 Flash",
        role: "Raciocínio econômico e baixa latência",
        context_max_tokens: 128000,
        recommended_for: "Revisão crítica, JSON e fallback custo/latência"
      },
      {
        id: "deepseek-v4-pro",
        label: "DeepSeek V4 Pro",
        role: "Raciocínio crítico",
        context_max_tokens: 128000,
        recommended_for: "QA, arquitetura e análise de riscos"
      }
    ],
    capabilities: {
      tool_calls: true,
      structured_output: true,
      streaming: true,
      repo_context: "medium"
    }
  },
  {
    id: "openai-compatible-custom",
    label: "OpenAI-compatible custom",
    provider: "openai-compatible-custom",
    kind: "openai-compatible",
    default_base_url: "",
    api_key_env: "CUSTOM_MODEL_API_KEY",
    description:
      "Endpoint próprio compatível com /chat/completions para modelos cloud escolhidos pelo usuário.",
    roles: ["custom", "fallback"],
    default_model: "",
    models: [],
    capabilities: {
      tool_calls: true,
      structured_output: true,
      streaming: true,
      repo_context: "custom"
    }
  }
];

export const DEFAULT_MOE_POLICY = {
  id: "moe_policy_sharedbrain",
  project_id: "sharedbrain",
  enabled: true,
  default_provider: "moe-router",
  privacy_mode: "repo-wide-redacted",
  repo_wide_auto: true,
  prefer_local_for_sensitive: true,
  max_cloud_context_tokens: 200000,
  max_file_bytes_per_export: 128 * 1024,
  max_files_per_export: 40,
  max_cost_usd_per_turn: 1,
  fallback_order: ["qwen", "deepseek", "zai-glm", "openai-compatible-custom", "local-model"],
  route_preferences: {
    general_chat: ["qwen", "deepseek"],
    repo_wide_ide: ["zai-glm", "qwen", "deepseek"],
    critical_reasoning: ["deepseek", "zai-glm", "qwen"],
    patch_planning: ["zai-glm", "deepseek", "qwen"],
    private_sensitive: ["local-model"],
    fallback: ["deepseek", "qwen", "openai-compatible-custom"]
  }
};

export function normalizeCloudProvider(value) {
  const provider = String(value ?? "").trim().toLowerCase();
  if (!provider) return "";
  if (provider === "glm" || provider === "zai" || provider === "z.ai") return "zai-glm";
  if (provider === "dashscope" || provider === "alibaba") return "qwen";
  if (provider === "custom") return "openai-compatible-custom";
  return provider;
}

export function cloudProviderById(providerId) {
  const provider = normalizeCloudProvider(providerId);
  return CLOUD_MODEL_CATALOG.find((item) => item.id === provider || item.provider === provider) ?? null;
}

export function mergeMoePolicy(row = {}) {
  return {
    ...DEFAULT_MOE_POLICY,
    ...(row ?? {}),
    route_preferences: {
      ...DEFAULT_MOE_POLICY.route_preferences,
      ...(row?.route_preferences ?? {})
    },
    fallback_order: Array.isArray(row?.fallback_order) && row.fallback_order.length
      ? row.fallback_order.map(normalizeCloudProvider).filter(Boolean)
      : [...DEFAULT_MOE_POLICY.fallback_order]
  };
}

export function cloudModelCatalog({ accounts = [], policy = DEFAULT_MOE_POLICY } = {}) {
  const configured = new Map(
    accounts
      .filter((account) => account?.enabled !== false)
      .map((account) => [normalizeCloudProvider(account.provider), account])
  );
  return {
    project_id: policy.project_id ?? "sharedbrain",
    policy: mergeMoePolicy(policy),
    providers: CLOUD_MODEL_CATALOG.map((provider) => {
      const account = configured.get(provider.id);
      return {
        ...provider,
        configured: Boolean(account?.configured || account?.secret_ref),
        enabled: account?.enabled !== false,
        selected_model: account?.model || provider.default_model,
        base_url: account?.base_url || provider.default_base_url,
        secret_ref: account?.secret_ref || "",
        secret_last_four: account?.secret_last_four || "",
        secret_persisted: Boolean(account?.secret_ref),
        status: account?.status || (account ? "configured" : "not_configured")
      };
    }),
    accounts
  };
}

function lowerText(...values) {
  return values.map((value) => String(value ?? "")).join("\n").toLowerCase();
}

export function classifyMoeIntent({ message = "", contextPack = {} } = {}) {
  const text = lowerText(message, contextPack.query, contextPack.content);
  const sensitive =
    /\b(secret|segredo|senha|token|cookie|privad[ao]|offline|local only|dados sens[ií]veis)\b/i.test(text);
  if (sensitive) return "private_sensitive";
  if (
    /\b(repo|repository|workspace|ide|cross[- ]file|refator|refactor|arquitetura|architecture|implemente|implement|patch|diff|migrat|v[aá]rios arquivos|projeto inteiro)\b/i.test(text)
  ) {
    return "repo_wide_ide";
  }
  if (
    /\b(racioc[ií]nio|reason|critique|cr[ií]tic|revis[aã]o|review|qa|bug|performance|seguran[cç]a|risco|validar|validate|json|tool)\b/i.test(text)
  ) {
    return "critical_reasoning";
  }
  return "general_chat";
}

function modelForProvider(providerId, routeType, account = {}) {
  const provider = cloudProviderById(providerId);
  if (!provider) return account.model ?? "";
  if (account.model) return account.model;
  if (provider.id === "deepseek" && routeType === "critical_reasoning") return "deepseek-v4-pro";
  return provider.default_model;
}

function reasonFor(routeType, providerId) {
  return ({
    general_chat: `Qwen/DeepSeek atendem chat geral com boa latência e custo.`,
    repo_wide_ide: `GLM-5.2 foi priorizado porque a tarefa parece envolver IDE, workspace ou múltiplos arquivos.`,
    critical_reasoning: `DeepSeek foi priorizado para raciocínio crítico, JSON estruturado e tool calls econômicos.`,
    patch_planning: `GLM-5.2 planeja alterações amplas e DeepSeek/Qwen podem atuar como críticos.`,
    private_sensitive: `A política de privacidade prioriza modelo local para conteúdo sensível.`,
    fallback: `Rota fallback escolhida por disponibilidade de provedor.`
  })[routeType] ?? `Rota ${routeType} selecionada para ${providerId}.`;
}

export function selectMoeRoute({
  message = "",
  contextPack = {},
  accounts = [],
  policy = DEFAULT_MOE_POLICY,
  localConnected = false,
  forcedProvider = "",
  forcedModel = ""
} = {}) {
  const merged = mergeMoePolicy(policy);
  const routeType = forcedProvider ? "custom" : classifyMoeIntent({ message, contextPack });
  const accountMap = new Map(
    accounts
      .filter((account) => account?.enabled !== false && (account?.configured || account?.secret_ref))
      .map((account) => [normalizeCloudProvider(account.provider), account])
  );
  if (localConnected) {
    accountMap.set("local-model", {
      provider: "local-model",
      model: "local-active",
      configured: true,
      enabled: true,
      base_url: "loopback"
    });
  }

  const candidates = forcedProvider
    ? [normalizeCloudProvider(forcedProvider)]
    : [
        ...(merged.route_preferences[routeType] ?? []),
        ...merged.fallback_order
      ].map(normalizeCloudProvider);
  const unique = [...new Set(candidates.filter(Boolean))];
  const selectedProvider =
    unique.find((provider) => accountMap.has(provider)) ??
    unique.find((provider) => provider !== "local-model") ??
    "qwen";
  const selectedAccount = accountMap.get(selectedProvider) ?? {};
  const providerMeta = cloudProviderById(selectedProvider);
  const model = forcedModel || modelForProvider(selectedProvider, routeType, selectedAccount);
  const baseUrl = selectedAccount.base_url || providerMeta?.default_base_url || "";
  const alternatives = unique
    .filter((provider) => provider !== selectedProvider)
    .map((provider) => ({
      provider,
      model: modelForProvider(provider, routeType, accountMap.get(provider) ?? {}),
      configured: accountMap.has(provider)
    }));
  const contextTokens = Number(contextPack.compiled_tokens ?? 0);
  const routePlan = {
    id: `route_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 8)}`,
    route_type: routeType,
    provider: selectedProvider,
    provider_label: providerMeta?.label ?? selectedProvider,
    model,
    base_url: baseUrl,
    configured: accountMap.has(selectedProvider),
    reason: reasonFor(routeType, selectedProvider),
    privacy_mode: routeType === "private_sensitive" ? "local-preferred" : merged.privacy_mode,
    repo_context_mode:
      merged.repo_wide_auto && ["repo_wide_ide", "patch_planning", "custom"].includes(routeType)
        ? "auto-redacted"
        : "context-pack-only",
    estimated_context_tokens: Math.min(
      Math.max(1, contextTokens),
      Number(merged.max_cloud_context_tokens ?? DEFAULT_MOE_POLICY.max_cloud_context_tokens)
    ),
    estimated_cost_usd: 0,
    requires_user_cloud_consent: routeType === "private_sensitive" && selectedProvider !== "local-model",
    alternatives
  };
  return redactRoutePlan(routePlan);
}

export function redactRoutePlan(routePlan) {
  return JSON.parse(redactSecrets(JSON.stringify(routePlan)));
}
