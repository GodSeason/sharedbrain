import { execFile, spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { nowIso } from "./ids.mjs";
import { redactSecrets } from "./redact.mjs";

const OLLAMA_ENDPOINT = "http://127.0.0.1:11434";
const LOCAL_MODEL_PROFILE_PREFIX = "op_local_model_";

const RUNTIMES = [
  {
    id: "ollama",
    name: "Ollama",
    kind: "desktop-runtime",
    open_source: true,
    license: "MIT",
    install_mode: "guided",
    endpoint: OLLAMA_ENDPOINT,
    description:
      "Padrão para usuário comum: baixa modelos locais e expõe uma API local sem chave externa."
  },
  {
    id: "llama.cpp",
    name: "llama.cpp",
    kind: "advanced-gguf",
    open_source: true,
    license: "MIT",
    install_mode: "manual",
    endpoint: "http://127.0.0.1:8080",
    description:
      "Motor GGUF avançado com controle fino de contexto, quantização, threads e RAM."
  },
  {
    id: "gpt4all",
    name: "GPT4All",
    kind: "desktop-app",
    open_source: true,
    license: "MIT",
    install_mode: "manual",
    endpoint: "",
    description:
      "Aplicativo desktop privado e simples para modelos locais; bom para usuário final."
  },
  {
    id: "jan",
    name: "Jan",
    kind: "desktop-app",
    open_source: true,
    license: "AGPL-3.0",
    install_mode: "detect",
    endpoint: "http://127.0.0.1:1337",
    description:
      "Alternativa open-source tipo ChatGPT local; o SharedBrain conecta quando o servidor local estiver ativo."
  },
  {
    id: "localai",
    name: "LocalAI",
    kind: "openai-compatible-stack",
    open_source: true,
    license: "MIT",
    install_mode: "manual-docker",
    endpoint: "http://127.0.0.1:8080",
    description:
      "Stack local OpenAI-compatible para power users, multimodal, embeddings e agentes."
  },
  {
    id: "textgen",
    name: "TextGen / oobabooga",
    kind: "advanced-desktop",
    open_source: true,
    license: "AGPL-3.0",
    install_mode: "manual",
    endpoint: "http://127.0.0.1:5000",
    description:
      "Interface avançada com UI + API para experimentação, tool calling e backends variados."
  },
  {
    id: "koboldcpp",
    name: "KoboldCpp",
    kind: "single-binary-gguf",
    open_source: true,
    license: "AGPL-3.0",
    install_mode: "manual",
    endpoint: "http://127.0.0.1:5001",
    description:
      "Binário único baseado em llama.cpp para GGUF leve, ótimo em máquinas simples."
  },
  {
    id: "vllm",
    name: "vLLM",
    kind: "gpu-server",
    open_source: true,
    license: "Apache-2.0",
    install_mode: "advanced-gpu",
    endpoint: "http://127.0.0.1:8000",
    description:
      "Servidor GPU de alta performance para nós fortes; não recomendado sem GPU dedicada."
  }
];

const MODELS = [
  {
    id: "qwen3-4b",
    runtime: "ollama",
    runtime_model: "qwen3:4b",
    display_name: "Qwen3 4B",
    family: "Qwen",
    category: "Recomendado para este PC",
    role: "Chat principal, código leve, agentes e ContextPack.",
    license: "Apache-2.0",
    open_source: true,
    context_max_tokens: 32768,
    context_claim: "32k no Qwen3 4B; variantes instruct/3.5 chegam a janelas maiores.",
    recommended_context_tokens: { low: 4096, standard: 8192, high: 32768 },
    min_ram_gb: 8,
    recommended_ram_gb: 12,
    runtime_ram_gb: 6,
    disk_gb: 3.0,
    quantization: "Q4_K_M",
    speed_estimate: "Médio em CPU; bom equilíbrio qualidade/recursos.",
    source_url: "https://ollama.com/library/qwen3:4b"
  },
  {
    id: "gemma3-1b",
    runtime: "ollama",
    runtime_model: "gemma3:1b",
    display_name: "Gemma 3 1B",
    family: "Gemma",
    category: "Leve",
    role: "Chat geral leve, resumo curto, triagem e jobs rápidos em máquinas fracas.",
    license: "Gemma Terms",
    open_source: false,
    open_weights: true,
    context_max_tokens: 128000,
    context_claim: "128k no model card; limitar por hardware no SharedBrain.",
    recommended_context_tokens: { low: 4096, standard: 8192, high: 16000 },
    min_ram_gb: 4,
    recommended_ram_gb: 8,
    runtime_ram_gb: 3,
    disk_gb: 1.0,
    quantization: "Q4_K_M",
    speed_estimate: "Rápido em CPU; melhor fallback para 8 GB RAM.",
    source_url: "https://ollama.com/library/gemma3:1b"
  },
  {
    id: "gemma3-4b",
    runtime: "ollama",
    runtime_model: "gemma3:4b",
    display_name: "Gemma 3 4B",
    family: "Gemma",
    category: "Leve",
    role: "Chat geral, resumo, multilingual e tarefas de suporte.",
    license: "Gemma Terms",
    open_source: false,
    open_weights: true,
    context_max_tokens: 128000,
    context_claim: "128k no model card; recomendado 4k-8k em nós leves.",
    recommended_context_tokens: { low: 4096, standard: 8192, high: 32768 },
    min_ram_gb: 8,
    recommended_ram_gb: 12,
    runtime_ram_gb: 6,
    disk_gb: 3.5,
    quantization: "Q4_K_M",
    speed_estimate: "Médio em CPU; bom para uso geral.",
    source_url: "https://ollama.com/library/gemma3:4b"
  },
  {
    id: "phi4-mini",
    runtime: "ollama",
    runtime_model: "phi4-mini",
    display_name: "Phi-4 mini instruct",
    family: "Phi",
    category: "Raciocínio",
    role: "Instrução, raciocínio leve, resumo longo e matemática moderada.",
    license: "MIT",
    open_source: true,
    context_max_tokens: 128000,
    context_claim: "128k no model card; usar 4k-16k conforme benchmark local.",
    recommended_context_tokens: { low: 4096, standard: 8192, high: 16000 },
    min_ram_gb: 8,
    recommended_ram_gb: 16,
    runtime_ram_gb: 7,
    disk_gb: 3.0,
    quantization: "Q4_K_M",
    speed_estimate: "Médio em CPU; bom para instruções precisas.",
    source_url: "https://ollama.com/library/phi4-mini"
  },
  {
    id: "llama32-1b",
    runtime: "ollama",
    runtime_model: "llama3.2:1b",
    display_name: "Llama 3.2 1B",
    family: "Llama",
    category: "Leve",
    role: "Triagem, reescrita, classificação e jobs rápidos.",
    license: "Llama 3.2 Community License",
    open_source: false,
    open_weights: true,
    context_max_tokens: 128000,
    context_claim: "128k informado pela Meta; licença não OSI.",
    recommended_context_tokens: { low: 4096, standard: 8192, high: 16000 },
    min_ram_gb: 4,
    recommended_ram_gb: 8,
    runtime_ram_gb: 3,
    disk_gb: 1.5,
    quantization: "Q4_K_M",
    speed_estimate: "Rápido em CPU; excelente fallback.",
    source_url: "https://ollama.com/library/llama3.2"
  },
  {
    id: "llama32-3b",
    runtime: "ollama",
    runtime_model: "llama3.2:3b",
    display_name: "Llama 3.2 3B",
    family: "Llama",
    category: "Leve",
    role: "Assistente leve para sumarização, diálogo e agentic retrieval.",
    license: "Llama 3.2 Community License",
    open_source: false,
    open_weights: true,
    context_max_tokens: 128000,
    context_claim: "128k informado pela Meta; licença não OSI.",
    recommended_context_tokens: { low: 4096, standard: 8192, high: 16000 },
    min_ram_gb: 8,
    recommended_ram_gb: 12,
    runtime_ram_gb: 5,
    disk_gb: 2.5,
    quantization: "Q4_K_M",
    speed_estimate: "Médio em CPU; bom para jobs rápidos.",
    source_url: "https://ollama.com/library/llama3.2:3b"
  },
  {
    id: "deepseek-r1-1_5b",
    runtime: "ollama",
    runtime_model: "deepseek-r1:1.5b",
    display_name: "DeepSeek R1 Distill Qwen 1.5B",
    family: "DeepSeek",
    category: "Raciocínio",
    role: "Raciocínio leve, matemática simples, planejamento e revisão crítica curta.",
    license: "MIT",
    open_source: true,
    context_max_tokens: 128000,
    context_claim: "Família R1 Distill com janelas longas; usar 4k-8k em nó leve.",
    recommended_context_tokens: { low: 4096, standard: 8192, high: 16000 },
    min_ram_gb: 4,
    recommended_ram_gb: 8,
    runtime_ram_gb: 4,
    disk_gb: 1.5,
    quantization: "Q4_K_M",
    speed_estimate: "Médio/rápido em CPU; raciocínio com latência maior.",
    source_url: "https://ollama.com/library/deepseek-r1:1.5b"
  },
  {
    id: "deepseek-r1-7b",
    runtime: "ollama",
    runtime_model: "deepseek-r1:7b",
    display_name: "DeepSeek R1 Distill Qwen 7B",
    family: "DeepSeek",
    category: "Raciocínio",
    role: "Raciocínio, matemática, planejamento e revisão crítica mais forte.",
    license: "MIT",
    open_source: true,
    context_max_tokens: 128000,
    context_claim: "Até 128k/131k em variantes; usar 4k-16k por padrão.",
    recommended_context_tokens: { low: 4096, standard: 8192, high: 16000 },
    min_ram_gb: 16,
    recommended_ram_gb: 24,
    runtime_ram_gb: 12,
    disk_gb: 5.0,
    quantization: "Q4_K_M",
    speed_estimate: "Lento em CPU; recomendado para 16 GB+ ou GPU.",
    source_url: "https://ollama.com/library/deepseek-r1"
  },
  {
    id: "mistral-small32-24b",
    runtime: "ollama",
    runtime_model: "mistral-small3.2",
    display_name: "Mistral Small 3.2 24B",
    family: "Mistral",
    category: "Nós fortes",
    role: "Qualidade alta para campanhas longas, revisão e nós com muita RAM/GPU.",
    license: "Apache-2.0",
    open_source: true,
    context_max_tokens: 128000,
    context_claim: "128k; não recomendado em nó de 8 GB.",
    recommended_context_tokens: { low: 8192, standard: 32768, high: 128000 },
    min_ram_gb: 32,
    recommended_ram_gb: 48,
    runtime_ram_gb: 28,
    disk_gb: 15.0,
    quantization: "Q4_K_M",
    speed_estimate: "Exige nó forte; CPU leve fica impraticável.",
    source_url: "https://ollama.com/library/mistral-small3.2"
  },
  {
    id: "qwen3-vl-8b",
    runtime: "llama.cpp",
    runtime_model: "qwen3-vl-8b-gguf",
    display_name: "Qwen3-VL 8B",
    family: "Qwen-VL",
    category: "Longo contexto",
    role: "Imagem, OCR e análise visual futura no UniBrain.",
    license: "Apache-2.0",
    open_source: true,
    context_max_tokens: 128000,
    context_claim: "Modelo multimodal; suporte local entra depois do texto v1.",
    recommended_context_tokens: { low: 4096, standard: 8192, high: 32768 },
    min_ram_gb: 24,
    recommended_ram_gb: 32,
    runtime_ram_gb: 18,
    requires_multimodal_support: true,
    disk_gb: 6.0,
    quantization: "GGUF Q4",
    speed_estimate: "Requer suporte multimodal local; não instalar por padrão.",
    source_url: "https://huggingface.co/Qwen/Qwen3-VL-8B-Instruct"
  }
];

function safeId(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function execFileText(command, args, { timeoutMs = 120000, env = process.env } = {}) {
  return new Promise((resolve) => {
    execFile(command, args, { timeout: timeoutMs, env, windowsHide: true }, (error, stdout, stderr) => {
      resolve({
        ok: !error,
        code: error?.code ?? 0,
        stdout: String(stdout ?? ""),
        stderr: String(stderr ?? error?.message ?? "")
      });
    });
  });
}

function spawnDetached(command, args) {
  const child = spawn(command, args, {
    detached: true,
    stdio: "ignore",
    windowsHide: true
  });
  child.unref();
  return child.pid;
}

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function findOllama() {
  const candidates = [
    process.env.OLLAMA_EXE,
    process.platform === "win32"
      ? path.join(process.env.LOCALAPPDATA ?? "", "Programs", "Ollama", "ollama.exe")
      : "",
    process.platform === "win32" ? "C:\\Program Files\\Ollama\\ollama.exe" : "",
    process.platform === "win32" ? "C:\\Program Files (x86)\\Ollama\\ollama.exe" : ""
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (await fileExists(candidate)) return candidate;
  }
  const lookup = process.platform === "win32"
    ? await execFileText("where.exe", ["ollama"], { timeoutMs: 5000 })
    : await execFileText("which", ["ollama"], { timeoutMs: 5000 });
  if (!lookup.ok) return "";
  return lookup.stdout.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? "";
}

async function detectGpu() {
  if (process.platform !== "win32") return { gpu_units: 0, gpu_vram_gb: 0, gpu_label: "" };
  const ps = await execFileText(
    "powershell.exe",
    [
      "-NoProfile",
      "-Command",
      "Get-CimInstance Win32_VideoController | Select-Object -First 2 Name,AdapterRAM | ConvertTo-Json -Compress"
    ],
    { timeoutMs: 5000 }
  );
  if (!ps.ok || !ps.stdout.trim()) return { gpu_units: 0, gpu_vram_gb: 0, gpu_label: "" };
  try {
    const parsed = JSON.parse(ps.stdout);
    const items = Array.isArray(parsed) ? parsed : [parsed];
    const usable = items.filter((item) => item?.Name);
    const vram = usable.reduce((sum, item) => sum + Number(item.AdapterRAM ?? 0), 0) / 1024 ** 3;
    return {
      gpu_units: usable.length,
      gpu_vram_gb: Math.max(0, Math.round(vram * 10) / 10),
      gpu_label: usable.map((item) => item.Name).join(" · ")
    };
  } catch {
    return { gpu_units: 0, gpu_vram_gb: 0, gpu_label: "" };
  }
}

async function detectMemory() {
  if (process.platform === "win32") {
    const ps = await execFileText(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        "Get-CimInstance Win32_OperatingSystem | Select-Object -First 1 TotalVisibleMemorySize,FreePhysicalMemory | ConvertTo-Json -Compress"
      ],
      { timeoutMs: 5000 }
    );
    if (ps.ok && ps.stdout.trim()) {
      try {
        const parsed = JSON.parse(ps.stdout);
        return {
          ram_gb: Math.max(1, Math.round((Number(parsed.TotalVisibleMemorySize ?? 0) / 1024 / 1024) * 10) / 10),
          free_ram_gb: Math.max(0, Math.round((Number(parsed.FreePhysicalMemory ?? 0) / 1024 / 1024) * 10) / 10)
        };
      } catch {}
    }
  }
  return {
    ram_gb: Math.max(1, Math.round((os.totalmem() / 1024 ** 3) * 10) / 10),
    free_ram_gb: Math.max(0, Math.round((os.freemem() / 1024 ** 3) * 10) / 10)
  };
}

async function diskFreeGb(rootPath) {
  try {
    const stat = await fs.statfs(rootPath);
    return Math.max(0, Math.round((stat.bavail * stat.bsize / 1024 ** 3) * 10) / 10);
  } catch {
    return 0;
  }
}

function contextFor(model, host) {
  const ram = Number(host.ram_gb ?? 0);
  const table = model.recommended_context_tokens;
  if (ram >= Math.max(24, model.recommended_ram_gb)) return Math.min(model.context_max_tokens, table.high);
  if (ram >= model.recommended_ram_gb) return Math.min(model.context_max_tokens, table.standard);
  return Math.min(model.context_max_tokens, table.low);
}

function safeContextFor(model, host, requested) {
  const safe = contextFor(model, host);
  const value = Number(requested ?? safe);
  if (!Number.isFinite(value) || value <= 0) return safe;
  return Math.max(1024, Math.min(value, safe));
}

function estimatedRuntimeRam(model, contextTokens) {
  const base = Number(model.runtime_ram_gb ?? model.min_ram_gb);
  const context = Number(contextTokens ?? 4096);
  const extraContext = Math.max(0, context - 4096) / 8192 * 0.75;
  return Math.round((base + extraContext) * 10) / 10;
}

function fitFor(model, host) {
  const ram = Number(host.ram_gb ?? 0);
  const freeRam = Number(host.free_ram_gb ?? 0);
  const disk = Number(host.disk_free_gb ?? 0);
  const recommendedContext = contextFor(model, host);
  const runtimeRam = estimatedRuntimeRam(model, recommendedContext);
  const ramOk = ram >= model.min_ram_gb;
  const runtimeRamOk = ram >= runtimeRam;
  const diskOk = disk === 0 || disk >= model.disk_gb + 1;
  const multimodalOk = model.requires_multimodal_support !== true || host.multimodal_enabled === true;
  const blocked = !ramOk || !runtimeRamOk || !diskOk || !multimodalOk;
  const reasons = [];
  if (!ramOk) reasons.push(`exige pelo menos ${model.min_ram_gb} GB RAM`);
  if (ramOk && !runtimeRamOk) reasons.push(`runtime pode precisar de ${runtimeRam} GB RAM para iniciar`);
  if (freeRam > 0 && freeRam < Math.min(runtimeRam, ram)) {
    reasons.push(`RAM livre atual ${freeRam} GB; feche apps ou use modelo menor se falhar ao iniciar`);
  }
  if (!diskOk) reasons.push(`exige cerca de ${model.disk_gb} GB livres`);
  if (!multimodalOk) reasons.push("suporte multimodal local ainda nao esta ativo no v1");
  return {
    status: blocked ? "blocked" : ram < model.recommended_ram_gb || reasons.length ? "limited" : "recommended",
    can_install: !blocked,
    recommended_context_tokens: recommendedContext,
    runtime_ram_gb: runtimeRam,
    reasons
  };
}

function normalizeModel(model, host, install = null, recommendedId = "") {
  const fit = fitFor(model, host);
  return {
    ...model,
    installed: install?.status === "installed" || install?.status === "running",
    running: install?.status === "running",
    install_status: install?.status ?? "not_installed",
    endpoint: install?.endpoint ?? RUNTIMES.find((runtime) => runtime.id === model.runtime)?.endpoint ?? "",
    installed_path: install?.installed_path ?? "",
    is_recommended: model.id === recommendedId,
    can_install: fit.can_install,
    fit_status: fit.status,
    fit_reasons: fit.reasons,
    context_recommended_tokens: fit.recommended_context_tokens,
    runtime_ram_gb: fit.runtime_ram_gb,
    mining_label: `Contexto máx. ${model.context_max_tokens.toLocaleString("en-US")} · recomendado neste nó ${fit.recommended_context_tokens.toLocaleString("en-US")} tokens`,
    resource_label: `${model.min_ram_gb}-${model.recommended_ram_gb} GB RAM · runtime ~${fit.runtime_ram_gb} GB · ${model.disk_gb} GB disco · ${model.quantization}`,
    openness_label: model.open_source
      ? `Open-source · ${model.license}`
      : `Open weights · ${model.license}`
  };
}

export class LocalModelCatalog {
  constructor({ config, store, events, machine, commandRunner } = {}) {
    this.config = config;
    this.store = store;
    this.events = events;
    this.machine = machine ?? (() => ({
      hostname: os.hostname(),
      platform: os.platform(),
      release: os.release(),
      architecture: os.arch(),
      cpu_cores: os.cpus().length,
      cpu_model: os.cpus()[0]?.model ?? "CPU",
      ram_gb: Math.max(1, Math.round(os.totalmem() / 1024 ** 3))
    }));
    this.commandRunner = commandRunner ?? execFileText;
  }

  async host() {
    const base = this.machine();
    const memory = Number.isFinite(Number(base.ram_gb)) && Number.isFinite(Number(base.free_ram_gb))
      ? {
          ram_gb: Number(base.ram_gb),
          free_ram_gb: Number(base.free_ram_gb)
        }
      : await detectMemory();
    const gpu =
      Number.isFinite(Number(base.gpu_vram_gb)) || Number.isFinite(Number(base.gpu_units))
        ? {
            gpu_units: Number(base.gpu_units ?? 0),
            gpu_vram_gb: Number(base.gpu_vram_gb ?? 0),
            gpu_label: String(base.gpu_label ?? "")
          }
        : await detectGpu();
    const disk = await diskFreeGb(this.config?.liveRoot ?? this.config?.workspaceRoot ?? process.cwd());
    return {
      hostname: base.hostname ?? os.hostname(),
      platform: base.platform ?? os.platform(),
      architecture: base.architecture ?? os.arch(),
      cpu_cores: Number(base.cpu_cores ?? os.cpus().length),
      cpu_model: base.cpu_model ?? os.cpus()[0]?.model ?? "CPU",
      ram_gb: Number(base.ram_gb ?? memory.ram_gb),
      free_ram_gb: Number(base.free_ram_gb ?? memory.free_ram_gb),
      disk_free_gb: disk,
      multimodal_enabled: base.multimodal_enabled === true,
      ...gpu
    };
  }

  async #installs() {
    return this.store.list(
      "operational_profiles",
      (row) =>
        row.project_id === this.config.defaultProjectId &&
        row.kind === "local-model-install"
    );
  }

  #recommendedId(host) {
    const ram = Number(host.ram_gb ?? 0);
    if (ram >= 32) return "mistral-small32-24b";
    if (ram >= 16) return "deepseek-r1-7b";
    if (ram >= 8) return "qwen3-4b";
    return "gemma3-1b";
  }

  async catalog() {
    const host = await this.host();
    const installs = new Map((await this.#installs()).map((row) => [row.model_id, row]));
    const recommendedId = this.#recommendedId(host);
    const models = MODELS.map((model) =>
      normalizeModel(model, host, installs.get(model.id), recommendedId)
    );
    const recommended = models.find((model) => model.id === recommendedId) ?? models[0];
    return {
      project_id: this.config.defaultProjectId,
      host,
      runtimes: RUNTIMES.map((runtime) => ({
        ...runtime,
        available: runtime.id === "ollama" || runtime.install_mode !== "advanced-gpu",
        recommended: runtime.id === "ollama"
      })),
      models,
      recommended,
      installed: [...installs.values()],
      updated_at: nowIso()
    };
  }

  async recommend() {
    const catalog = await this.catalog();
    return {
      project_id: catalog.project_id,
      host: catalog.host,
      model: catalog.recommended,
      alternatives: catalog.models
        .filter((model) => model.can_install && model.id !== catalog.recommended.id)
        .slice(0, 4)
    };
  }

  #findModel(modelId) {
    const model = MODELS.find((entry) => entry.id === modelId || entry.runtime_model === modelId);
    if (!model) throw new Error(`Unknown local model: ${modelId}`);
    return model;
  }

  async #upsertInstall(model, patch) {
    const id = `${LOCAL_MODEL_PROFILE_PREFIX}${safeId(model.id)}`;
    return this.store.upsert(
      "operational_profiles",
      (row) => row.id === id,
      {
        id,
        project_id: this.config.defaultProjectId,
        kind: "local-model-install",
        provider: "local-model",
        model_id: model.id,
        model: model.runtime_model,
        display_name: model.display_name,
        runtime: model.runtime,
        runtime_model: model.runtime_model,
        quantization: model.quantization,
        context_tokens: patch.context_tokens,
        endpoint: patch.endpoint,
        installed_path: patch.installed_path ?? "",
        status: patch.status,
        local_only: true,
        secret_persisted: false,
        updated_at: nowIso(),
        ...patch
      },
      "op"
    );
  }

  async install(input = {}) {
    if (input.approved !== true) {
      throw new Error("Local model install requires explicit user approval");
    }
    const model = this.#findModel(input.model_id);
    const host = await this.host();
    const fit = fitFor(model, host);
    if (!fit.can_install) {
      throw new Error(`${model.display_name} não cabe neste nó: ${fit.reasons.join("; ")}`);
    }
    const endpoint = String(input.endpoint || RUNTIMES.find((runtime) => runtime.id === model.runtime)?.endpoint || OLLAMA_ENDPOINT).replace(/\/$/, "");
    const contextTokens = safeContextFor(model, host, input.context_tokens ?? fit.recommended_context_tokens);

    await this.#upsertInstall(model, {
      status: "installing",
      endpoint,
      context_tokens: contextTokens,
      install_started_at: nowIso()
    });

    if (input.skip_download === true) {
      const row = await this.#upsertInstall(model, {
        status: input.skip_start === true ? "installed" : "running",
        endpoint,
        context_tokens: contextTokens,
        installed_path: `deterministic://${model.runtime}/${model.runtime_model}`,
        installed_at: nowIso()
      });
      await this.events.publish("live.local_model_installed", {
        project_id: this.config.defaultProjectId,
        model_id: model.id,
        runtime: model.runtime,
        deterministic: true
      });
      return this.#installResult(model, row, host, "installed");
    }

    if (model.runtime !== "ollama") {
      const row = await this.#upsertInstall(model, {
        status: "manual_required",
        endpoint,
        context_tokens: contextTokens,
        install_url: model.source_url,
        installed_path: ""
      });
      return this.#installResult(model, row, host, "manual_required");
    }

    let ollamaPath = await findOllama();
    if (!ollamaPath && input.allow_runtime_install === true && process.platform === "win32") {
      await this.commandRunner(
        "winget.exe",
        [
          "install",
          "--id",
          "Ollama.Ollama",
          "-e",
          "--accept-package-agreements",
          "--accept-source-agreements"
        ],
        { timeoutMs: 20 * 60 * 1000 }
      );
      ollamaPath = await findOllama();
    }
    if (!ollamaPath) {
      const row = await this.#upsertInstall(model, {
        status: "runtime_missing",
        endpoint,
        context_tokens: contextTokens,
        install_url: "https://ollama.com/download",
        installed_path: ""
      });
      return this.#installResult(model, row, host, "runtime_missing");
    }
    if (input.allow_download !== true) {
      const row = await this.#upsertInstall(model, {
        status: "ready_to_install",
        endpoint,
        context_tokens: contextTokens,
        installed_path: ollamaPath,
        requires_download_confirmation: true
      });
      return this.#installResult(model, row, host, "ready_to_install");
    }

    const pulled = await this.commandRunner(
      ollamaPath,
      ["pull", model.runtime_model],
      { timeoutMs: Number(input.timeout_ms ?? 45 * 60 * 1000) }
    );
    if (!pulled.ok) {
      await this.#upsertInstall(model, {
        status: "error",
        endpoint,
        context_tokens: contextTokens,
        installed_path: ollamaPath,
        error: redactSecrets(pulled.stderr).slice(0, 800)
      });
      throw new Error(`Falha ao baixar ${model.display_name}: ${redactSecrets(pulled.stderr).slice(0, 240)}`);
    }
    await this.start({ model_id: model.id, approved: true, installed_path: ollamaPath, endpoint });
    const row = await this.#upsertInstall(model, {
      status: "running",
      endpoint,
      context_tokens: contextTokens,
      installed_path: ollamaPath,
      installed_at: nowIso()
    });
    await this.events.publish("live.local_model_installed", {
      project_id: this.config.defaultProjectId,
      model_id: model.id,
      runtime: model.runtime
    });
    return this.#installResult(model, row, host, "running");
  }

  #installResult(model, row, host, status) {
    return {
      project_id: this.config.defaultProjectId,
      status,
      model: normalizeModel(model, host, row, model.id),
      install: row,
      chat_settings: {
        provider: "local-model",
        runtime: model.runtime,
        model: model.runtime_model,
        model_id: model.id,
        quantization: model.quantization,
        context_tokens: row.context_tokens,
        endpoint: row.endpoint,
        installed_path: row.installed_path,
        status: ["installed", "running"].includes(status) ? "configured" : status
      }
    };
  }

  async status() {
    return this.catalog();
  }

  async start(input = {}) {
    if (input.approved !== true) throw new Error("Local model start requires explicit approval");
    const model = this.#findModel(input.model_id);
    const endpoint = String(input.endpoint || OLLAMA_ENDPOINT).replace(/\/$/, "");
    if (model.runtime === "ollama" && input.skip_start !== true) {
      try {
        const response = await fetch(`${endpoint}/api/tags`, {
          signal: AbortSignal.timeout(1500)
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
      } catch {
        const ollamaPath = input.installed_path || await findOllama();
        if (ollamaPath) {
          spawnDetached(ollamaPath, ["serve"]);
        }
      }
    }
    const row = await this.#upsertInstall(model, {
      status: "running",
      endpoint,
      context_tokens: safeContextFor(model, await this.host(), input.context_tokens),
      installed_path: input.installed_path ?? "",
      started_at: nowIso()
    });
    await this.events.publish("live.local_model_started", {
      project_id: this.config.defaultProjectId,
      model_id: model.id,
      runtime: model.runtime
    });
    return { status: "running", install: row };
  }

  async stop(input = {}) {
    if (input.approved !== true) throw new Error("Local model stop requires explicit approval");
    const model = this.#findModel(input.model_id);
    const row = await this.#upsertInstall(model, {
      status: "installed",
      endpoint: input.endpoint ?? OLLAMA_ENDPOINT,
      context_tokens: safeContextFor(model, await this.host(), input.context_tokens),
      stopped_at: nowIso()
    });
    await this.events.publish("live.local_model_stopped", {
      project_id: this.config.defaultProjectId,
      model_id: model.id,
      runtime: model.runtime
    });
    return { status: "installed", install: row };
  }

  async benchmark(input = {}) {
    const model = this.#findModel(input.model_id);
    const host = await this.host();
    const contextTokens = safeContextFor(model, host, input.context_tokens);
    if (input.skip_benchmark === true) {
      return {
        project_id: this.config.defaultProjectId,
        model_id: model.id,
        runtime: model.runtime,
        context_tokens: contextTokens,
        status: "estimated",
        tokens_per_second: host.ram_gb >= model.recommended_ram_gb ? 18 : 8,
        first_token_ms: host.ram_gb >= model.recommended_ram_gb ? 1200 : 2800,
        note: "Benchmark determinístico sem chamar modelo real."
      };
    }
    const endpoint = String(input.endpoint || OLLAMA_ENDPOINT).replace(/\/$/, "");
    const started = Date.now();
    const response = await fetch(`${endpoint}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: model.runtime_model,
        messages: [{ role: "user", content: "Responda apenas: OK" }],
        stream: false,
        options: { num_ctx: contextTokens, temperature: 0 }
      }),
      signal: AbortSignal.timeout(Number(input.timeout_ms ?? 120000))
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload?.error ?? `Benchmark local retornou HTTP ${response.status}`);
    const elapsed = Math.max(1, Date.now() - started);
    const outputTokens = Number(payload.eval_count ?? 1);
    const result = {
      project_id: this.config.defaultProjectId,
      model_id: model.id,
      runtime: model.runtime,
      context_tokens: contextTokens,
      status: "completed",
      tokens_per_second: Math.round((outputTokens / elapsed) * 1000 * 10) / 10,
      first_token_ms: Number(payload.prompt_eval_duration ?? 0) / 1_000_000,
      note: "Benchmark local concluído."
    };
    await this.events.publish("live.local_model_benchmarked", {
      project_id: this.config.defaultProjectId,
      model_id: model.id,
      runtime: model.runtime,
      tokens_per_second: result.tokens_per_second
    });
    return result;
  }
}
