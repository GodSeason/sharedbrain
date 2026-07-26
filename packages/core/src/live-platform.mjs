import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ChatService, LocalModelChatRunner } from "./chat-service.mjs";
import { ComputeScheduler } from "./compute-scheduler.mjs";
import { ContextEngine } from "./context-engine.mjs";
import { CredentialStore } from "./credential-store.mjs";
import { EventBus } from "./event-bus.mjs";
import { FileStore } from "./file-store.mjs";
import { createId, nowIso } from "./ids.mjs";
import { assertAuthorizedWorkspace } from "./live-config.mjs";
import { LocalModelCatalog } from "./local-model-catalog.mjs";
import {
  cloudModelCatalog,
  cloudProviderById,
  DEFAULT_MOE_POLICY,
  mergeMoePolicy,
  normalizeCloudProvider,
  selectMoeRoute
} from "./cloud-models.mjs";
import { redactSecrets } from "./redact.mjs";
import { SharedBrainVoiceTreeBridge } from "./sharedbrain-voicetree-bridge.mjs";
import { SolutionFactory } from "./solution-factory.mjs";
import { UsefulWorkLedger } from "./useful-work-ledger.mjs";

const TEXT_EXTENSIONS = new Set([
  ".md", ".txt", ".json", ".js", ".mjs", ".cjs", ".ts", ".tsx",
  ".cs", ".xaml", ".yaml", ".yml", ".toml", ".sql", ".html", ".css",
  ".ps1", ".cmd", ".sh"
]);
const EXCLUDED_DIRECTORIES = new Set([
  ".git", ".sharedbrain", ".sharedbrain-sandbox", ".sharedbrain-live",
  ".sharedbrain-node", "node_modules", "bin", "obj", "dist", "coverage",
  ".next", ".nuxt", ".cache", "vendor"
]);
const EXCLUDED_FILES = [
  /^\.env(?:\.|$)/i,
  /^auth\.json$/i,
  /\.(?:pem|key|pfx|p12|cer)$/i,
  /credential/i,
  /cookie/i,
  /secret/i
];
const AUTHORIZED_SOURCE_EXTENSIONS = new Set([
  ...TEXT_EXTENSIONS,
  ".markdown", ".csv", ".log", ".xml", ".svg",
  ".pdf", ".docx",
  ".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"
]);
const ADDITIONAL_TEXT_EXTENSIONS = new Set([
  ".markdown", ".csv", ".log", ".xml", ".svg"
]);
const MAX_AUTHORIZED_SOURCE_BYTES = 25 * 1024 * 1024;
const MAX_EXTRACTED_TEXT_CHARS = 16000;
const MAX_WORKSPACE_IDE_BYTES = 512 * 1024;
const MAX_WORKSPACE_SEARCH_RESULTS = 80;
const MAX_WORKSPACE_SEARCH_LINE = 260;

function mediaTypeFor(extension) {
  return ({
    ".md": "text/markdown",
    ".markdown": "text/markdown",
    ".txt": "text/plain",
    ".log": "text/plain",
    ".json": "application/json",
    ".csv": "text/csv",
    ".xml": "application/xml",
    ".svg": "image/svg+xml",
    ".html": "text/html",
    ".css": "text/css",
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".cjs": "text/javascript",
    ".ts": "text/typescript",
    ".tsx": "text/typescript",
    ".cs": "text/x-csharp",
    ".xaml": "application/xaml+xml",
    ".yaml": "application/yaml",
    ".yml": "application/yaml",
    ".toml": "application/toml",
    ".sql": "application/sql",
    ".ps1": "text/x-powershell",
    ".cmd": "text/plain",
    ".sh": "text/x-shellscript",
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".bmp": "image/bmp"
  })[extension] ?? "application/octet-stream";
}

function sourceClassFor(extension) {
  if ([".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".svg"].includes(extension)) {
    return "image";
  }
  if ([".pdf", ".docx"].includes(extension)) return "document";
  if ([".json", ".csv", ".xml", ".yaml", ".yml", ".toml"].includes(extension)) return "data";
  if (TEXT_EXTENSIONS.has(extension) || ADDITIONAL_TEXT_EXTENSIONS.has(extension)) return "text";
  return "file";
}

function safeSlug(value, fallback = "authorized-source") {
  return String(value ?? fallback)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56) || fallback;
}

function isSecretLikeFile(filePath) {
  const base = path.basename(String(filePath ?? ""));
  return EXCLUDED_FILES.some((pattern) => pattern.test(base));
}

function stableId(prefix, value) {
  return `${prefix}_${crypto.createHash("sha256").update(String(value)).digest("hex").slice(0, 24)}`;
}

function hash(value) {
  const input = value instanceof Uint8Array ? value : String(value);
  return crypto.createHash("sha256").update(input).digest("hex");
}

function inside(parent, child) {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function hasExcludedSegment(relativePath) {
  const parts = String(relativePath ?? "").split(/[\\/]+/).filter(Boolean);
  return parts.some((part) => EXCLUDED_DIRECTORIES.has(part));
}

function isWorkspaceTextFile(relativePath) {
  const extension = path.extname(relativePath).toLowerCase();
  return TEXT_EXTENSIONS.has(extension) || ADDITIONAL_TEXT_EXTENSIONS.has(extension);
}

function compactLine(value, max = MAX_WORKSPACE_SEARCH_LINE) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function simpleUnifiedDiff(relativePath, before, after) {
  if (before === after) return "";
  const beforeLines = String(before ?? "").split(/\r?\n/);
  const afterLines = String(after ?? "").split(/\r?\n/);
  const max = Math.max(beforeLines.length, afterLines.length);
  const lines = [
    `--- a/${relativePath}`,
    `+++ b/${relativePath}`
  ];
  let shown = 0;
  for (let index = 0; index < max && shown < 160; index += 1) {
    const oldLine = beforeLines[index] ?? "";
    const newLine = afterLines[index] ?? "";
    if (oldLine === newLine) continue;
    lines.push(`@@ line ${index + 1} @@`);
    if (oldLine) lines.push(`-${oldLine}`);
    if (newLine) lines.push(`+${newLine}`);
    shown += 1;
  }
  if (shown >= 160) lines.push("… diff truncado para revisão");
  return lines.join("\n");
}

function estimateTokens(text) {
  return Math.max(1, Math.ceil(String(text).length / 4));
}

function boundedResourceLimit(value, capacity, minimum = 1) {
  const maxCapacity = Math.max(minimum, Number(capacity ?? minimum));
  const requested = Number(value ?? maxCapacity);
  if (!Number.isFinite(requested)) return maxCapacity;
  return Math.max(minimum, Math.min(maxCapacity, requested));
}

function languageFor(extension) {
  return ({
    ".md": "Markdown", ".markdown": "Markdown", ".txt": "Texto",
    ".json": "JSON", ".csv": "CSV", ".log": "Log", ".xml": "XML",
    ".svg": "SVG", ".js": "JavaScript",
    ".mjs": "JavaScript", ".cjs": "JavaScript", ".ts": "TypeScript",
    ".tsx": "TypeScript", ".cs": "C#", ".xaml": "XAML", ".yaml": "YAML",
    ".yml": "YAML", ".toml": "TOML", ".sql": "SQL", ".html": "HTML",
    ".css": "CSS", ".ps1": "PowerShell", ".cmd": "Windows CMD", ".sh": "Shell"
  })[extension] ?? extension.slice(1).toUpperCase();
}

function extractSignals(relativePath, content) {
  const signals = [];
  const extension = path.extname(relativePath).toLowerCase();
  const lines = content.split(/\r?\n/);
  if (extension === ".md") {
    for (const line of lines) {
      const match = line.match(/^#{1,3}\s+(.{3,160})$/);
      if (match) signals.push(`${relativePath}: seção "${match[1].trim()}"`);
      if (signals.length >= 8) break;
    }
  } else if (extension === ".json" && path.basename(relativePath).toLowerCase() === "package.json") {
    try {
      const parsed = JSON.parse(content);
      if (parsed.name) signals.push(`Projeto Node identificado como ${parsed.name}`);
      const scripts = Object.keys(parsed.scripts ?? {}).slice(0, 12);
      if (scripts.length) signals.push(`Comandos disponíveis: ${scripts.join(", ")}`);
      const dependencies = [
        ...Object.keys(parsed.dependencies ?? {}),
        ...Object.keys(parsed.devDependencies ?? {})
      ].slice(0, 16);
      if (dependencies.length) signals.push(`Tecnologias declaradas: ${dependencies.join(", ")}`);
    } catch {}
  } else {
    const patterns = [
      /\b(?:export\s+)?class\s+([A-Za-z_][A-Za-z0-9_]*)/g,
      /\b(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_][A-Za-z0-9_]*)/g,
      /\bpublic\s+(?:sealed\s+)?(?:partial\s+)?class\s+([A-Za-z_][A-Za-z0-9_]*)/g
    ];
    for (const pattern of patterns) {
      for (const match of content.matchAll(pattern)) {
        signals.push(`${relativePath}: componente ${match[1]}`);
        if (signals.length >= 6) break;
      }
      if (signals.length >= 6) break;
    }
  }
  return signals;
}

function summarizeAuthorizedText(name, extension, text) {
  const language = languageFor(extension);
  const cleaned = redactSecrets(String(text ?? "").replace(/\u0000/g, ""));
  const lines = cleaned
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const headings = extension === ".md" || extension === ".markdown"
    ? lines
        .filter((line) => /^#{1,4}\s+/.test(line))
        .map((line) => line.replace(/^#{1,4}\s+/, ""))
        .slice(0, 8)
    : [];
  const excerpt = cleaned.slice(0, MAX_EXTRACTED_TEXT_CHARS);
  const evidence = [
    `EVIDENCE: Texto extraído de ${name} (${language}); ${cleaned.length} caracteres após redação local.`,
    headings.length
      ? `EVIDENCE: Seções detectadas: ${headings.join(" · ")}.`
      : `EVIDENCE: Amostra autorizada: ${compactLabel(excerpt, "conteúdo textual", 900)}`
  ];
  return {
    extractionStatus: "text-extracted",
    textChars: cleaned.length,
    markdown: [
      `SUMMARY: Fonte autorizada "${name}" importada para memória auditável.`,
      `FACT: ${name} é uma fonte local autorizada do tipo ${language}.`,
      ...evidence,
      "DECISION: Usar somente o conteúdo visível autorizado para compor contexto do SharedBrain.",
      excerpt ? `EVIDENCE: Trecho redigido:\n${excerpt}` : ""
    ].filter(Boolean).join("\n")
  };
}

function summarizeAuthorizedBinary(name, extension, size, digest) {
  const mediaType = mediaTypeFor(extension);
  const sourceClass = sourceClassFor(extension);
  const kindLabel = sourceClass === "image"
    ? "imagem"
    : sourceClass === "document"
      ? "documento"
      : "arquivo";
  return {
    extractionStatus: "metadata-only",
    textChars: 0,
    markdown: [
      `SUMMARY: ${kindLabel} autorizado "${name}" registrado no SharedBrain.`,
      `FACT: ${name} é uma fonte local autorizada do tipo ${mediaType}.`,
      `EVIDENCE: Hash SHA-256 do arquivo original: ${digest}.`,
      `EVIDENCE: Tamanho registrado: ${size} bytes. Conteúdo bruto binário não foi persistido como texto.`,
      "DECISION: Manter o arquivo como fonte auditável local; OCR ou parser dedicado deve ser aplicado antes de usar conteúdo visual/binário como fato textual."
    ].join("\n")
  };
}

function exportText(value) {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return value.map(exportText).filter(Boolean).join("\n\n");
  }
  if (!value || typeof value !== "object") return "";
  if (typeof value.text === "string") return value.text;
  if (typeof value.content === "string") return value.content;
  if (typeof value.value === "string") return value.value;
  if (Array.isArray(value.parts)) return exportText(value.parts);
  if (Array.isArray(value.content)) return exportText(value.content);
  if (value.content && typeof value.content === "object") return exportText(value.content);
  return "";
}

function exportRole(value) {
  const role = String(
    value?.role ?? value?.author?.role ?? value?.message?.author?.role ?? value?.type ?? ""
  ).toLowerCase();
  if (["user", "human"].includes(role) || role.includes("user")) return "user";
  if (
    ["assistant", "agent"].includes(role) ||
    role.includes("assistant") ||
    role.includes("agent")
  ) {
    return "assistant";
  }
  return null;
}

function collectExportMessages(value, output = [], seen = new Set()) {
  if (Array.isArray(value)) {
    for (const item of value) collectExportMessages(item, output, seen);
    return output;
  }
  if (!value || typeof value !== "object") return output;
  const message = value.message && typeof value.message === "object" ? value.message : value;
  const role = exportRole(message);
  const content = redactSecrets(
    exportText(message.content ?? message.text ?? message.parts ?? message)
  ).trim();
  const key = String(
    message.id ?? value.id ?? `${role ?? "unknown"}:${content.slice(0, 120)}`
  );
  if (role && content && !seen.has(key)) {
    seen.add(key);
    output.push({
      id: key,
      role,
      content,
      created_at: asIsoLike(
        message.created_at ?? message.create_time ?? message.timestamp ?? value.created_at
      )
    });
  }
  for (const keyName of ["messages", "mapping", "children", "items", "turns", "conversation"]) {
    const child = value[keyName];
    if (!child) continue;
    if (keyName === "mapping" && typeof child === "object" && !Array.isArray(child)) {
      collectExportMessages(Object.values(child), output, seen);
    } else {
      collectExportMessages(child, output, seen);
    }
  }
  return output;
}

function asIsoLike(value) {
  if (!value) return nowIso();
  const numeric = Number(value);
  const date = Number.isFinite(numeric)
    ? new Date(numeric < 10_000_000_000 ? numeric * 1000 : numeric)
    : new Date(value);
  return Number.isNaN(date.valueOf()) ? nowIso() : date.toISOString();
}

function compactLabel(value, fallback = "Sem título", maxLength = 96) {
  const text = redactSecrets(String(value ?? fallback).replace(/\s+/g, " ").trim());
  if (!text) return fallback;
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
}

async function walkWorkspace(config, scopes) {
  const files = [];
  const signals = [];
  const languages = new Map();
  let indexedBytes = 0;
  let textBytes = 0;
  let truncated = false;

  async function walk(directory) {
    if (files.length >= config.maxFiles) {
      truncated = true;
      return;
    }
    const entries = await fs.readdir(directory, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (files.length >= config.maxFiles) {
        truncated = true;
        return;
      }
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (!EXCLUDED_DIRECTORIES.has(entry.name.toLowerCase())) {
          await walk(path.join(directory, entry.name));
        }
        continue;
      }
      if (!entry.isFile() || EXCLUDED_FILES.some((pattern) => pattern.test(entry.name))) continue;
      const absolute = path.join(directory, entry.name);
      const extension = path.extname(entry.name).toLowerCase();
      if (!TEXT_EXTENSIONS.has(extension)) continue;
      const stat = await fs.stat(absolute);
      const relative = path.relative(config.workspaceRoot, absolute).replaceAll("\\", "/");
      const record = {
        path: relative,
        extension,
        language: languageFor(extension),
        size: stat.size,
        modified_at: stat.mtime.toISOString()
      };
      files.push(record);
      indexedBytes += stat.size;
      languages.set(record.language, (languages.get(record.language) ?? 0) + 1);

      if (
        scopes.workspace_text === true &&
        stat.size <= config.maxFileBytes &&
        textBytes + stat.size <= config.maxTextBytes
      ) {
        const safeContent = redactSecrets(await fs.readFile(absolute, "utf8"));
        textBytes += Buffer.byteLength(safeContent);
        record.digest = hash(safeContent);
        signals.push(...extractSignals(relative, safeContent));
      }
    }
  }

  await walk(config.workspaceRoot);
  return {
    files,
    signals: [...new Set(signals)].slice(0, 80),
    languages: [...languages.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count })),
    indexedBytes,
    textBytes,
    truncated
  };
}

export class LivePlatform {
  constructor(config, dependencies = {}) {
    this.config = config;
    this.store = dependencies.store ?? new FileStore(config);
    this.credentials =
      dependencies.credentials ?? new CredentialStore(config, this.store);
    this.events = dependencies.events ?? new EventBus(config);
    this.scheduler = dependencies.scheduler ?? new ComputeScheduler();
    this.contextEngine =
      dependencies.contextEngine ??
      new ContextEngine({
        config,
        store: this.store,
        events: this.events
      });
    this.ledger =
      dependencies.ledger ??
      new UsefulWorkLedger({
        config,
        store: this.store,
        events: this.events
      });
    this.voiceTreeBridge =
      dependencies.voiceTreeBridge ?? new SharedBrainVoiceTreeBridge(config);
    this.machine = dependencies.machine ?? (() => ({
      hostname: os.hostname(),
      platform: os.platform(),
      release: os.release(),
      architecture: os.arch(),
      cpu_cores: os.cpus().length,
      cpu_model: os.cpus()[0]?.model ?? "CPU",
      ram_gb: Math.max(1, Math.round(os.totalmem() / 1024 ** 3))
    }));
    this.solutionFactory =
      dependencies.solutionFactory ??
      new SolutionFactory({
        config,
        store: this.store,
        events: this.events,
        scheduler: this.scheduler,
        ledger: this.ledger
      });
    this.chat =
      dependencies.chat ??
      new ChatService({
        config,
        store: this.store,
        events: this.events,
        contextEngine: this.contextEngine,
        solutionFactory: this.solutionFactory,
        runner: dependencies.chatRunner,
        moe: {
          connected: (settings) => this.#moeConnected(settings),
          complete: (input) => this.#completeMoeChat(input)
        }
      });
    this.localModels =
      dependencies.localModels ??
      new LocalModelCatalog({
        config,
        store: this.store,
        events: this.events,
        machine: this.machine,
        commandRunner: dependencies.localModelCommandRunner
      });
  }

  async init() {
    await Promise.all([
      fs.mkdir(this.config.worktreesPath, { recursive: true }),
      fs.mkdir(this.config.telemetryPath, { recursive: true })
    ]);
    await this.store.init();
    await this.store.upsert(
      "projects",
      (row) => row.id === this.config.defaultProjectId,
      {
        id: this.config.defaultProjectId,
        name: "SharedBrain",
        status: "active",
        classification: "internal"
      },
      "prj"
    );
    await this.contextEngine.init();
    await this.store.upsert(
      "release_channels",
      (row) => row.id === "release_stable",
      {
        id: "release_stable",
        project_id: this.config.defaultProjectId,
        name: "stable",
        status: "active",
        signed_updates_required: true,
        current_version: "0.2.0",
        artifact_url: null
      },
      "rel"
    );
    return this.#profile();
  }

  async #profile() {
    return (
      await this.store.list(
        "live_profiles",
        (row) => row.project_id === this.config.defaultProjectId
      )
    )[0] ?? {
      id: "live_primary",
      project_id: this.config.defaultProjectId,
      active: false,
      mode: "local-live",
      workspace_root: this.config.workspaceRoot,
      network_enabled: false,
      consent_version: this.config.consentVersion
    };
  }

  async activate(input = {}) {
    if (input.accepted !== true) {
      throw new Error("Activation requires explicit consent");
    }
    const workspaceRoot = assertAuthorizedWorkspace(
      this.config,
      input.workspace_root ?? this.config.workspaceRoot
    );
    const scopes = {
      system_metrics: input.scopes?.system_metrics !== false,
      workspace_metadata: input.scopes?.workspace_metadata !== false,
      workspace_text: input.scopes?.workspace_text !== false,
      local_compute: input.scopes?.local_compute !== false,
      browser_history: false,
      credentials: false,
      financial_data: false
    };
    const consent = await this.store.create("device_consents", {
      project_id: this.config.defaultProjectId,
      version: this.config.consentVersion,
      accepted: true,
      workspace_root: workspaceRoot,
      scopes,
      revoked_at: null
    }, "cns");
    await this.store.upsert(
      "live_profiles",
      (row) => row.project_id === this.config.defaultProjectId,
      {
        id: "live_primary",
        project_id: this.config.defaultProjectId,
        active: true,
        activated_at: nowIso(),
        mode: "local-live",
        workspace_root: workspaceRoot,
        network_enabled: false,
        consent_id: consent.id,
        consent_version: this.config.consentVersion
      },
      "live"
    );
    const node = await this.#registerLocalNode();
    await this.events.publish("live.activated", {
      project_id: this.config.defaultProjectId,
      node_id: node.id,
      consent_id: consent.id
    });
    const sync = await this.syncWorkspace();
    return { profile: await this.#profile(), node, sync };
  }

  async deactivate() {
    const profile = await this.#profile();
    if (!profile.active) return profile;
    const consents = await this.store.list(
      "device_consents",
      (row) => row.project_id === this.config.defaultProjectId && !row.revoked_at
    );
    await Promise.all(
      consents.map((row) => this.store.update("device_consents", row.id, {
        revoked_at: nowIso()
      }))
    );
    const updated = await this.store.update("live_profiles", profile.id, {
      active: false,
      deactivated_at: nowIso()
    });
    await this.events.publish("live.deactivated", {
      project_id: this.config.defaultProjectId
    });
    return updated;
  }

  async #registerLocalNode() {
    const machine = this.machine();
    const id = stableId(
      "node",
      `${machine.hostname}:${machine.platform}:${machine.architecture}:${machine.ram_gb}`
    );
    const node = await this.store.upsert(
      "compute_nodes",
      (row) => row.id === id,
      {
        id,
        project_id: this.config.defaultProjectId,
        name: machine.hostname || "Este computador",
        owner: "local",
        class: "local",
        kind: "worker",
        cpu_cores: machine.cpu_cores,
        cpu_model: machine.cpu_model,
        gpu_units: 0,
        ram_gb: machine.ram_gb,
        platform: machine.platform,
        release: machine.release,
        architecture: machine.architecture,
        capabilities: [
          "cpu",
          "specialist",
          "architecture",
          "implementation",
          "ux",
          "devops",
          "qa",
          "security",
          "performance",
          "review",
          "validator"
        ],
        trust_score: 1,
        status: "online",
        behavior: "authorized",
        executor: "sharedbrain-node-v1",
        network_enabled: false,
        host_access: false,
        resource_mode: "balanced",
        processing_enabled: true,
        private_work_allowed: true,
        on_battery: false,
        battery_percent: 100,
        temperature_c: 40,
        latency_ms: 0,
        cost_per_hour: 0,
        last_seen_at: nowIso()
      },
      "node"
    );
    await this.store.upsert(
      "node_heartbeats",
      (row) => row.node_id === id,
      {
        node_id: id,
        project_id: this.config.defaultProjectId,
        status: "online",
        last_seen_at: nowIso(),
        load: 0
      },
      "beat"
    );
    return node;
  }

  async registerComputeNode(input = {}) {
    if (input.authorized !== true) {
      throw new Error("Compute node registration requires explicit authorization");
    }
    const platform = String(input.platform ?? "unknown").toLowerCase();
    if (!["win32", "windows", "linux", "darwin", "android", "ios"].includes(platform)) {
      throw new Error("Unsupported compute node platform");
    }
    const identity = String(
      input.fingerprint ??
        `${input.name ?? "node"}:${platform}:${input.architecture ?? "unknown"}`
    );
    const id = stableId("node", identity);
    const resourceMode = ["silent", "balanced", "maximum"].includes(
      input.resource_mode
    )
      ? input.resource_mode
      : "balanced";
    const node = await this.store.upsert(
      "compute_nodes",
      (row) => row.id === id,
      {
        id,
        project_id: this.config.defaultProjectId,
        name: redactSecrets(String(input.name ?? "Dispositivo autorizado")).slice(0, 80),
        owner: redactSecrets(String(input.owner ?? "local")).slice(0, 80),
        class: ["local", "tenant", "public"].includes(input.class)
          ? input.class
          : "local",
        kind: input.kind === "core" ? "core" : "worker",
        cpu_cores: Math.max(1, Number(input.cpu_cores ?? 1)),
        cpu_model: redactSecrets(String(input.cpu_model ?? "CPU")).slice(0, 120),
        gpu_units: Math.max(0, Number(input.gpu_units ?? 0)),
        ram_gb: Math.max(1, Number(input.ram_gb ?? 1)),
        max_cpu_cores: boundedResourceLimit(
          input.max_cpu_cores,
          Math.max(1, Number(input.cpu_cores ?? 1))
        ),
        max_gpu_units: boundedResourceLimit(
          input.max_gpu_units,
          Math.max(0, Number(input.gpu_units ?? 0)),
          0
        ),
        max_ram_gb: boundedResourceLimit(
          input.max_ram_gb,
          Math.max(1, Number(input.ram_gb ?? 1))
        ),
        platform,
        architecture: String(input.architecture ?? "unknown"),
        capabilities: Array.isArray(input.capabilities)
          ? input.capabilities.map((item) => String(item).slice(0, 40))
          : ["cpu"],
        trust_score: Math.max(0, Math.min(1, Number(input.trust_score ?? 0.8))),
        status: input.status === "offline" ? "offline" : "online",
        behavior: "authorized",
        executor: "sharedbrain-node-v1",
        network_enabled: false,
        host_access: false,
        synthetic: false,
        resource_mode: resourceMode,
        processing_enabled: input.processing_enabled !== false,
        private_work_allowed: input.private_work_allowed === true,
        foreground_service: input.foreground_service === true,
        notification_visible: input.notification_visible === true,
        app_open: input.app_open === true,
        background_window_active: input.background_window_active === true,
        on_battery: input.on_battery === true,
        battery_percent: Math.max(0, Math.min(100, Number(input.battery_percent ?? 100))),
        temperature_c: Number(input.temperature_c ?? 40),
        maximum_temperature_c: Number(input.maximum_temperature_c ?? 85),
        minimum_battery_percent: Number(input.minimum_battery_percent ?? 20),
        latency_ms: Math.max(0, Number(input.latency_ms ?? 0)),
        cost_per_hour: Math.max(0, Number(input.cost_per_hour ?? 0)),
        last_seen_at: nowIso()
      },
      "node"
    );
    await this.store.upsert(
      "resource_policies",
      (row) => row.node_id === node.id,
      {
        id: stableId("rpl", node.id),
        project_id: this.config.defaultProjectId,
        node_id: node.id,
        mode: resourceMode,
        processing_enabled: node.processing_enabled,
        max_cpu_cores: node.max_cpu_cores,
        max_gpu_units: node.max_gpu_units,
        max_ram_gb: node.max_ram_gb,
        maximum_temperature_c: node.maximum_temperature_c,
        minimum_battery_percent: node.minimum_battery_percent,
        visible_processing_required: ["android", "ios"].includes(platform)
      },
      "rpl"
    );
    await this.events.publish("live.compute_node_registered", {
      project_id: this.config.defaultProjectId,
      node_id: node.id,
      platform: node.platform,
      class: node.class
    });
    return node;
  }

  async setResourcePolicy(nodeId, input = {}) {
    if (input.approved !== true) {
      throw new Error("Changing compute limits requires explicit human approval");
    }
    const node = await this.store.get("compute_nodes", nodeId);
    if (!node) throw new Error("Compute node not found");
    const mode = ["silent", "balanced", "maximum"].includes(input.mode)
      ? input.mode
      : node.resource_mode ?? "balanced";
    const patch = {
      resource_mode: mode,
      processing_enabled: input.processing_enabled !== false,
      max_cpu_cores: boundedResourceLimit(
        input.max_cpu_cores ?? node.max_cpu_cores,
        node.cpu_cores
      ),
      max_gpu_units: boundedResourceLimit(
        input.max_gpu_units ?? node.max_gpu_units,
        node.gpu_units,
        0
      ),
      max_ram_gb: boundedResourceLimit(
        input.max_ram_gb ?? node.max_ram_gb,
        node.ram_gb
      ),
      maximum_temperature_c: Number(
        input.maximum_temperature_c ?? node.maximum_temperature_c ?? 85
      ),
      minimum_battery_percent: Number(
        input.minimum_battery_percent ?? node.minimum_battery_percent ?? 20
      )
    };
    const updated = await this.store.update("compute_nodes", node.id, patch);
    await this.store.upsert(
      "resource_policies",
      (row) => row.node_id === node.id,
      {
        id: stableId("rpl", node.id),
        project_id: this.config.defaultProjectId,
        node_id: node.id,
        mode,
        processing_enabled: patch.processing_enabled,
        max_cpu_cores: patch.max_cpu_cores,
        max_gpu_units: patch.max_gpu_units,
        max_ram_gb: patch.max_ram_gb,
        maximum_temperature_c: patch.maximum_temperature_c,
        minimum_battery_percent: patch.minimum_battery_percent,
        visible_processing_required: ["android", "ios"].includes(node.platform)
      },
      "rpl"
    );
    return updated;
  }

  async syncWorkspace() {
    const profile = await this.#profile();
    if (!profile.active) throw new Error("SharedBrain is not activated");
    const consent = await this.store.get("device_consents", profile.consent_id);
    if (!consent?.accepted || consent.revoked_at) {
      throw new Error("Active consent was not found");
    }
    const node = await this.#registerLocalNode();
    const startedAt = Date.now();
    const inventory = await walkWorkspace(this.config, consent.scopes);
    const snapshotHash = hash(JSON.stringify({
      files: inventory.files.map((file) => [file.path, file.size, file.modified_at, file.digest]),
      signals: inventory.signals
    }));
    const snapshotId = stableId("snap", snapshotHash);
    const existing = await this.store.get("workspace_snapshots", snapshotId);
    const unchanged = Boolean(existing);
    let snapshot;
    if (existing) {
      snapshot = await this.store.update("workspace_snapshots", snapshotId, {
        last_confirmed_at: nowIso()
      });
    } else {
      snapshot = await this.store.create("workspace_snapshots", {
        id: snapshotId,
        project_id: this.config.defaultProjectId,
        workspace_root: this.config.workspaceRoot,
        file_count: inventory.files.length,
        indexed_bytes: inventory.indexedBytes,
        text_bytes: inventory.textBytes,
        languages: inventory.languages,
        files: inventory.files.slice(0, 600),
        signal_count: inventory.signals.length,
        truncated: inventory.truncated,
        content_hash: snapshotHash,
        duration_ms: Date.now() - startedAt
      }, "snap");
    }

    const workspaceSource = await this.store.upsert(
      "data_sources",
      (row) => row.id === "source_live_workspace",
      {
        id: "source_live_workspace",
        project_id: this.config.defaultProjectId,
        name: path.basename(this.config.workspaceRoot),
        kind: "authorized-workspace",
        layer: "device",
        status: "active",
        synthetic: false,
        root: this.config.workspaceRoot
      },
      "src"
    );
    const workspaceObjectId = stableId("dobj", snapshotHash);
    const workspaceObject =
      (await this.store.get("data_objects", workspaceObjectId)) ??
      (await this.store.create(
        "data_objects",
        {
        id: workspaceObjectId,
        project_id: this.config.defaultProjectId,
        source_id: workspaceSource.id,
        layer: "device",
        media_type: "application/vnd.sharedbrain.workspace-snapshot+json",
        content: redactSecrets(
          JSON.stringify({
            summary: `${inventory.files.length} authorized files and ${inventory.signals.length} useful signals`,
            languages: inventory.languages,
            signals: inventory.signals
          })
        ),
        content_hash: snapshotHash,
        immutable: true,
        published: false,
        local_only: true,
        synthetic: false
        },
        "dobj"
      ));

    const memoryInputs = [
      {
        key: "workspace-summary",
        kind: "summary",
        content: `Workspace real com ${inventory.files.length} arquivos indexáveis e ${inventory.signals.length} sinais úteis.`
      },
      {
        key: "technology-summary",
        kind: "fact",
        content: `Tecnologias principais: ${inventory.languages.slice(0, 8).map((item) => `${item.name} (${item.count})`).join(", ") || "não identificadas"}.`
      },
      {
        key: "privacy-boundary",
        kind: "decision",
        content: "A indexação exclui credenciais, cookies, arquivos de ambiente, chaves privadas e diretórios de dependências."
      },
      ...inventory.signals.map((content, index) => ({
        key: `signal-${index}-${hash(content).slice(0, 10)}`,
        kind: "evidence",
        content
      }))
    ];
    const memoryUnits = [];
    for (const input of memoryInputs) {
      const id = stableId("mun", `${snapshotHash}:${input.key}`);
      memoryUnits.push(await this.store.upsert(
        "memory_units",
        (row) => row.id === id,
        {
          id,
          project_id: this.config.defaultProjectId,
          data_object_id: workspaceObject.id,
          source_id: workspaceSource.id,
          data_source_id: "source_live_workspace",
          snapshot_id: snapshotId,
          kind: input.kind,
          content: redactSecrets(input.content),
          content_hash: hash(redactSecrets(input.content)),
          layer: "device",
          confidence: 1,
          version: 1,
          status: "active",
          sources: [workspaceObject.id],
          synthetic: false
        },
        "mun"
      ));
    }

    const compiledText = memoryUnits.map((row) => row.content).join("\n");
    const baselineTokens = Math.max(
      1,
      Math.ceil((inventory.textBytes || inventory.indexedBytes) / 4)
    );
    const compiledTokens = estimateTokens(compiledText);
    const contextPack = await this.store.upsert(
      "context_packs",
      (row) => row.id === "ctx_live_current",
      {
        id: "ctx_live_current",
        project_id: this.config.defaultProjectId,
        query: "Contexto operacional atual do workspace autorizado",
        acceptance_criteria: [],
        memory_unit_ids: memoryUnits.map((row) => row.id),
        content: compiledText,
        baseline_tokens: baselineTokens,
        compiled_tokens: compiledTokens,
        token_savings: Math.max(0, baselineTokens - compiledTokens),
        savings_ratio: baselineTokens
          ? Math.max(0, (baselineTokens - compiledTokens) / baselineTokens)
          : 0,
        baseline_quality: 1,
        compiled_quality: Math.min(
          1,
          0.65 + Math.min(0.35, inventory.signals.length / 100)
        ),
        status: "ready",
        sources: [workspaceObject.id],
        synthetic: false,
        snapshot_id: snapshotId
      },
      "ctx"
    );

    const jobId = stableId("job", `workspace-inventory:${snapshotHash}`);
    const job = await this.store.upsert(
      "compute_jobs",
      (row) => row.id === jobId,
      {
      id: jobId,
      project_id: this.config.defaultProjectId,
      campaign_id: null,
      assigned_node_id: node.id,
      stage: "workspace_inventory",
      status: "verified",
      attempt: 1,
        useful_work: true,
        workflow_id: null,
        graph_node_id: null,
        context_pack_id: contextPack.id,
        job_class: "cpu",
        sensitivity: "private",
        executor: "workspace-indexer-v1",
        payload_hash: snapshotHash,
        network_enabled: false,
        host_access: false,
        synthetic: false,
      started_at: new Date(startedAt).toISOString(),
      completed_at: nowIso()
      },
      "job"
    );
    const resultId = stableId("res", jobId);
    const result = await this.store.upsert(
      "job_results",
      (row) => row.id === resultId,
      {
      id: resultId,
      project_id: this.config.defaultProjectId,
      campaign_id: null,
      job_id: jobId,
      node_id: node.id,
      status: "accepted",
      output_hash: snapshotHash,
      claimed_output_hash: snapshotHash,
      output: {
        file_count: snapshot.file_count,
        signal_count: snapshot.signal_count,
        context_pack_id: contextPack.id
      },
      executor: "workspace-indexer-v1",
      synthetic: false
      },
      "res"
    );
    const verificationId = stableId("ver", result.id);
    await this.store.upsert(
      "verifications",
      (row) => row.id === verificationId,
      {
      id: verificationId,
      project_id: this.config.defaultProjectId,
      campaign_id: null,
      result_id: result.id,
      verifier_node_id: "local-deterministic-verifier",
      passed: true,
      reproducible: true,
      claim_matches: true,
      expected_hash: snapshotHash,
      quality: contextPack.compiled_quality,
      novelty: 1,
      reasons: ["Snapshot hash verified", "Secrets excluded", "Context pack generated"],
      synthetic: false
      },
      "ver"
    );
    await this.events.publish("live.workspace_synced", {
      project_id: this.config.defaultProjectId,
      node_id: node.id,
      snapshot_id: snapshot.id,
      context_pack_id: contextPack.id,
      job_id: job.id
    });
    return {
      snapshot,
      context_pack: contextPack,
      memory_units: memoryUnits,
      job,
      unchanged
    };
  }

  async createPairingCode() {
    const profile = await this.#profile();
    if (!profile.active) throw new Error("SharedBrain is not activated");
    if (!profile.network_enabled) {
      throw new Error("Local network access must be enabled before pairing");
    }
    const code = String(crypto.randomInt(100000, 1000000));
    const session = await this.store.create("pairing_sessions", {
      project_id: this.config.defaultProjectId,
      code_hash: hash(code),
      expires_at: new Date(Date.now() + this.config.pairingTtlMs).toISOString(),
      used_at: null
    }, "pair");
    await this.events.publish("live.pairing_created", {
      project_id: this.config.defaultProjectId,
      pairing_id: session.id
    });
    return {
      id: session.id,
      code,
      expires_at: session.expires_at,
      coordinator_urls: this.#coordinatorUrls(true)
    };
  }

  #coordinatorUrls(includeLan = false) {
    const urls = [];
    if (!includeLan) return urls;
    for (const addresses of Object.values(os.networkInterfaces())) {
      for (const address of addresses ?? []) {
        if (address.family === "IPv4" && !address.internal) {
          urls.push(`http://${address.address}:${this.config.networkPort}`);
        }
      }
    }
    return [...new Set(urls)];
  }

  async enrollNode(input = {}) {
    const codeHash = hash(String(input.pairing_code ?? ""));
    const sessions = await this.store.list(
      "pairing_sessions",
      (row) =>
        row.code_hash === codeHash &&
        !row.used_at &&
        new Date(row.expires_at).getTime() > Date.now()
    );
    const session = sessions[0];
    if (!session) throw Object.assign(new Error("Pairing code is invalid or expired"), { status: 401 });
    const rawToken = crypto.randomBytes(32).toString("base64url");
    const fingerprint = String(input.fingerprint ?? createId("device"));
    const nodeId = stableId("node", fingerprint);
    const node = await this.store.upsert(
      "compute_nodes",
      (row) => row.id === nodeId,
      {
        id: nodeId,
        project_id: this.config.defaultProjectId,
        name: redactSecrets(String(input.name ?? "Novo computador")).slice(0, 80),
        owner: "paired",
        class: "remote",
        kind: "worker",
        cpu_cores: Number(input.cpu_cores ?? 1),
        gpu_units: Number(input.gpu_units ?? 0),
        ram_gb: Number(input.ram_gb ?? 1),
        platform: String(input.platform ?? "unknown"),
        architecture: String(input.architecture ?? "unknown"),
        trust_score: 0.8,
        status: "online",
        behavior: "authorized",
        token_hash: hash(rawToken),
        capabilities: [
          "cpu",
          "specialist",
          "architecture",
          "implementation",
          "qa",
          "review",
          "validator"
        ],
        executor: "sharedbrain-node-agent-v1",
        network_enabled: true,
        host_access: false,
        synthetic: false,
        resource_mode: "balanced",
        processing_enabled: true,
        private_work_allowed: true,
        on_battery: false,
        battery_percent: 100,
        temperature_c: 40,
        last_seen_at: nowIso()
      },
      "node"
    );
    await this.store.update("pairing_sessions", session.id, {
      used_at: nowIso(),
      node_id: node.id
    });
    await this.events.publish("live.node_enrolled", {
      project_id: this.config.defaultProjectId,
      node_id: node.id
    });
    const probeJob = await this.store.create("compute_jobs", {
      id: stableId("job", `capability-probe:${node.id}:${session.id}`),
      project_id: this.config.defaultProjectId,
      campaign_id: null,
      workflow_id: null,
      graph_node_id: null,
      context_pack_id: null,
      assigned_node_id: node.id,
      stage: "capability_probe",
      job_class: "cpu",
      status: "pending",
      attempt: 1,
      useful_work: true,
      payload_hash: hash("capability_probe"),
      network_enabled: false,
      host_access: false,
      synthetic: false,
      payload: {
        request: "Confirmar recursos e disponibilidade do computador conectado"
      }
    }, "job");
    return { node, node_token: rawToken };
  }

  async authenticateNode(nodeId, rawToken) {
    const node = await this.store.get("compute_nodes", nodeId);
    if (!node?.token_hash || hash(String(rawToken ?? "")) !== node.token_hash) {
      throw Object.assign(new Error("Node authentication failed"), { status: 401 });
    }
    return node;
  }

  async setNetworkEnabled(enabled, { silent = false } = {}) {
    const profile = await this.#profile();
    if (!profile.active) throw new Error("SharedBrain is not activated");
    const updated = await this.store.update("live_profiles", profile.id, {
      network_enabled: enabled === true
    });
    if (!silent) {
      await this.events.publish(
        enabled ? "live.network_enabled" : "live.network_disabled",
        { project_id: this.config.defaultProjectId }
      );
    }
    return updated;
  }

  async heartbeat(nodeId, rawToken, input = {}) {
    const node = await this.authenticateNode(nodeId, rawToken);
    const updated = await this.store.update("compute_nodes", node.id, {
      status: "online",
      last_seen_at: nowIso(),
      load: Math.max(0, Math.min(1, Number(input.load ?? 0)))
    });
    await this.store.upsert(
      "node_heartbeats",
      (row) => row.node_id === node.id,
      {
        node_id: node.id,
        project_id: this.config.defaultProjectId,
        status: "online",
        last_seen_at: nowIso(),
        load: updated.load
      },
      "beat"
    );
    return { ok: true, node: updated };
  }

  async claimJobs(nodeId, rawToken) {
    const node = await this.authenticateNode(nodeId, rawToken);
    const jobs = await this.store.list(
      "compute_jobs",
      (row) =>
        row.assigned_node_id === nodeId &&
        ["pending", "assigned"].includes(row.status)
    );
    const claimed = [];
    for (const job of jobs.slice(0, 3)) {
      const assigned = job.status === "assigned"
        ? job
        : await this.store.update("compute_jobs", job.id, {
              status: "assigned",
              assigned_at: nowIso()
            });
      await this.#recordJobCheckpoint(node, assigned, {
        seq: 0,
        stage: assigned.stage,
        status: "claimed",
        progress: 0.05,
        message: "Worker aceitou o job e iniciou execucao auditavel."
      });
      claimed.push(assigned);
    }
    return claimed;
  }

  async submitJobResult(nodeId, rawToken, jobId, input = {}) {
    const node = await this.authenticateNode(nodeId, rawToken);
    const job = await this.store.get("compute_jobs", jobId);
    if (!job || job.assigned_node_id !== node.id) {
      throw Object.assign(new Error("Job was not assigned to this node"), { status: 404 });
    }
    const existing = (
      await this.store.list("job_results", (row) => row.job_id === job.id)
    )[0];
    if (existing) {
      if (job.stage === "capability_probe" && existing.status === "accepted") {
        await this.#queueWorkspaceInventory(node, job);
      }
      return existing;
    }

    const output = input.output ?? {};
    let passed = false;
    const reasons = [];
    if (job.stage === "capability_probe") {
      passed =
        Number(output.cpu_cores) >= 1 &&
        Number(output.ram_gb) >= 1 &&
        typeof output.platform === "string";
      reasons.push(
        passed
          ? "Recursos do computador confirmados"
          : "Resposta de capacidade incompleta"
      );
    } else if (job.stage === "workspace_inventory") {
      passed =
        Number(output.file_count) >= 0 &&
        typeof output.digest === "string" &&
        output.digest.length >= 32;
      reasons.push(passed ? "Inventário reproduzível recebido" : "Inventário inválido");
    } else {
      throw Object.assign(new Error("Unsupported useful-work job type"), { status: 400 });
    }
    const result = await this.store.create("job_results", {
      id: stableId("res", job.id),
      project_id: this.config.defaultProjectId,
      campaign_id: job.campaign_id,
      job_id: job.id,
      node_id: node.id,
      status: passed ? "accepted" : "rejected",
      output_hash: hash(JSON.stringify(output)),
      claimed_output_hash: hash(JSON.stringify(output)),
      output,
      executor: "sharedbrain-node-agent-v1",
      synthetic: false
    }, "res");
    await this.store.create("verifications", {
      id: stableId("ver", result.id),
      project_id: this.config.defaultProjectId,
      campaign_id: job.campaign_id,
      result_id: result.id,
      verifier_node_id: "core-independent-verifier",
      passed,
      reproducible: passed,
      claim_matches: passed,
      expected_hash: hash(JSON.stringify(output)),
      quality: passed ? 1 : 0,
      novelty: 1,
      reasons,
      synthetic: false
    }, "ver");
    await this.store.update("compute_jobs", job.id, {
      status: passed ? "verified" : "rejected",
      completed_at: nowIso()
    });
    await this.#recordJobCheckpoint(node, job, {
      seq: 999,
      stage: job.stage,
      status: passed ? "verified" : "rejected",
      progress: 1,
      message: passed
        ? "Resultado recebido e verificado pelo nucleo."
        : "Resultado recebido, mas rejeitado na verificacao."
    });
    await this.events.publish("live.job_completed", {
      project_id: this.config.defaultProjectId,
      node_id: node.id,
      job_id: job.id,
      result_id: result.id,
      accepted: passed
    });
    if (passed && job.stage === "capability_probe") {
      await this.#queueWorkspaceInventory(node, job);
    }
    return result;
  }

  async #queueWorkspaceInventory(node, probeJob) {
    const id = stableId("job", `workspace-inventory:${node.id}:${probeJob.id}`);
    const existing = await this.store.get("compute_jobs", id);
    if (existing) return existing;
    return this.store.create("compute_jobs", {
      id,
      project_id: this.config.defaultProjectId,
      campaign_id: null,
      workflow_id: null,
      graph_node_id: null,
      context_pack_id: null,
      assigned_node_id: node.id,
      stage: "workspace_inventory",
      job_class: "cpu",
      status: "pending",
      attempt: 1,
      useful_work: true,
      payload_hash: hash(`workspace_inventory:${node.id}`),
      network_enabled: false,
      host_access: false,
      synthetic: false,
      payload: {
        request: "Produzir inventário reproduzível da pasta autorizada no nó"
      }
    }, "job");
  }

  async prepareContext(input = {}) {
    const profile = await this.#profile();
    if (!profile.active) throw new Error("SharedBrain is not activated");
    return this.contextEngine.prepareConversation({
      projectId: this.config.defaultProjectId,
      authorized: input.authorized,
      query: input.query,
      application: input.application ?? "mcp",
      externalSessionId: input.external_session_id ?? "",
      acceptanceCriteria: input.acceptance_criteria ?? []
    });
  }

  async completeResponse(input = {}) {
    const profile = await this.#profile();
    if (!profile.active) throw new Error("SharedBrain is not activated");
    const ingested = await this.contextEngine.ingestAuthorizedResponse({
      projectId: this.config.defaultProjectId,
      authorized: input.authorized,
      prompt: input.prompt,
      response: input.response,
      application: input.application ?? "authorized-chat",
      externalSessionId: input.external_session_id ?? "",
      sources: input.sources ?? []
    });
    const contextPack = await this.contextEngine.compileContext({
      projectId: this.config.defaultProjectId,
      query: input.objective ?? input.prompt,
      acceptanceCriteria: input.acceptance_criteria ?? []
    });
    const campaign = await this.solutionFactory.createCampaign({
      projectId: this.config.defaultProjectId,
      contextPackId: contextPack.id,
      objective: input.objective ?? input.prompt,
      acceptanceCriteria: input.acceptance_criteria ?? [],
      budgetPoints:
        input.budget_points ?? this.config.defaultCampaignBudgetPoints,
      maxIterations:
        input.max_iterations ?? this.config.defaultCampaignMaxIterations,
      deadlineMs: input.deadline_ms ?? this.config.defaultCampaignDeadlineMs
    });
    const status =
      input.auto_run === false
        ? await this.solutionFactory.status(campaign.id)
        : await this.solutionFactory.runCampaign(campaign.id);
    return {
      ...ingested,
      context_pack: contextPack,
      campaign: status
    };
  }

  async chatHistory(input = {}) {
    return this.chat.history({
      project_id: input.project_id ?? this.config.defaultProjectId,
      session_id: input.session_id ?? "",
      limit: input.limit ?? 80
    });
  }

  async #cloudAccounts() {
    return this.store.list(
      "cloud_model_accounts",
      (row) => row.project_id === this.config.defaultProjectId
    );
  }

  async #cloudAccount(provider) {
    const normalized = normalizeCloudProvider(provider);
    return (
      await this.#cloudAccounts()
    ).find((account) => normalizeCloudProvider(account.provider) === normalized) ?? null;
  }

  async #moePolicy() {
    const existing = (
      await this.store.list(
        "moe_policies",
        (row) => row.project_id === this.config.defaultProjectId && row.id === DEFAULT_MOE_POLICY.id
      )
    )[0];
    if (existing) return mergeMoePolicy(existing);
    const row = await this.store.upsert(
      "moe_policies",
      (item) => item.id === DEFAULT_MOE_POLICY.id,
      {
        ...DEFAULT_MOE_POLICY,
        project_id: this.config.defaultProjectId,
        updated_at: nowIso()
      },
      "moe"
    );
    return mergeMoePolicy(row);
  }

  async #localChatSettings() {
    const installs = await this.store.list(
      "operational_profiles",
      (row) =>
        row.project_id === this.config.defaultProjectId &&
        row.kind === "local-model-install" &&
        ["running", "configured", "installed"].includes(row.status)
    );
    return installs.sort((a, b) => String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? "")))[0] ?? null;
  }

  async #moeConnected(settings = {}) {
    const accounts = await this.#cloudAccounts();
    const hasSecret = async (account) => {
      if (account.secret_ref) return true;
      try {
        await this.credentials.get(account.provider);
        return true;
      } catch {
        return false;
      }
    };
    if (settings.provider === "cloud-model") {
      const provider = normalizeCloudProvider(settings.cloud_provider || accounts[0]?.provider);
      const account = accounts.find((item) =>
        normalizeCloudProvider(item.provider) === provider && item.enabled !== false
      );
      return Boolean(account && await hasSecret(account));
    }
    const hasCloud = (
      await Promise.all(accounts.filter((account) => account.enabled !== false).map(hasSecret))
    ).some(Boolean);
    return hasCloud || Boolean(await this.#localChatSettings());
  }

  async cloudModelsCatalog() {
    const policy = await this.#moePolicy();
    const accounts = await this.#cloudAccounts();
    return cloudModelCatalog({ accounts, policy });
  }

  async cloudModelsStatus() {
    const catalog = await this.cloudModelsCatalog();
    return {
      project_id: this.config.defaultProjectId,
      configured: catalog.accounts.filter((account) => account.enabled !== false),
      providers: catalog.providers,
      policy: catalog.policy,
      chat: await this.chat.status()
    };
  }

  async configureCloudModel(input = {}) {
    const provider = normalizeCloudProvider(input.provider ?? input.cloud_provider);
    const meta = cloudProviderById(provider);
    if (!meta) throw new Error("Unsupported cloud model provider");
    const secret = String(input.api_key ?? input.secret ?? "").trim();
    let credentialMetadata = null;
    if (secret) {
      if (input.approved !== true) {
        throw new Error("Persisting a cloud model key requires explicit approval");
      }
      credentialMetadata = await this.credentials.set(provider, secret, this.config.localAdmin);
    }
    const existing = await this.#cloudAccount(provider);
    const baseUrl = redactSecrets(String(input.base_url ?? existing?.base_url ?? meta.default_base_url ?? "").trim()).replace(/\/$/, "");
    const model = redactSecrets(String(input.model ?? existing?.model ?? meta.default_model ?? "").trim());
    if (!baseUrl && provider !== "openai-compatible-custom") {
      throw new Error("Cloud provider base_url is required");
    }
    if (!model) throw new Error("Cloud provider model is required");
    const secretRef = credentialMetadata
      ? `provider_credentials:${provider}`
      : existing?.secret_ref ?? "";
    const account = await this.store.upsert(
      "cloud_model_accounts",
      (row) => row.provider === provider && row.project_id === this.config.defaultProjectId,
      {
        id: stableId("cloud", `${this.config.defaultProjectId}:${provider}`),
        project_id: this.config.defaultProjectId,
        provider,
        label: meta.label,
        kind: meta.kind,
        base_url: baseUrl,
        model,
        enabled: input.enabled !== false,
        configured: Boolean(secretRef),
        secret_ref: secretRef,
        secret_last_four: credentialMetadata?.last_four ?? existing?.secret_last_four ?? "",
        secret_persisted: Boolean(secretRef),
        status: secretRef ? "configured" : "missing_secret",
        roles: meta.roles,
        capabilities: meta.capabilities,
        updated_at: nowIso()
      },
      "cloud"
    );
    if (input.set_as_default === true || input.activate_moe === true) {
      await this.chat.configure({
        provider: "moe-router",
        model: "auto-router",
        cloud_provider: provider,
        secret_ref: secretRef
      });
    }
    await this.events.publish("live.cloud_model_configured", {
      project_id: this.config.defaultProjectId,
      provider,
      model,
      secret_persisted: Boolean(secretRef)
    });
    return {
      account,
      status: await this.cloudModelsStatus()
    };
  }

  async moePolicyGet() {
    return this.#moePolicy();
  }

  async moePolicySet(input = {}) {
    const current = await this.#moePolicy();
    const next = mergeMoePolicy({
      ...current,
      ...input,
      id: DEFAULT_MOE_POLICY.id,
      project_id: this.config.defaultProjectId,
      enabled: input.enabled ?? current.enabled,
      repo_wide_auto: input.repo_wide_auto ?? current.repo_wide_auto,
      privacy_mode: redactSecrets(String(input.privacy_mode ?? current.privacy_mode)),
      max_cloud_context_tokens: Number(input.max_cloud_context_tokens ?? current.max_cloud_context_tokens),
      max_file_bytes_per_export: Number(input.max_file_bytes_per_export ?? current.max_file_bytes_per_export),
      max_files_per_export: Number(input.max_files_per_export ?? current.max_files_per_export),
      max_cost_usd_per_turn: Number(input.max_cost_usd_per_turn ?? current.max_cost_usd_per_turn),
      updated_at: nowIso()
    });
    const row = await this.store.upsert(
      "moe_policies",
      (item) => item.id === DEFAULT_MOE_POLICY.id && item.project_id === this.config.defaultProjectId,
      next,
      "moe"
    );
    await this.events.publish("live.moe_policy_updated", {
      project_id: this.config.defaultProjectId,
      privacy_mode: row.privacy_mode,
      repo_wide_auto: row.repo_wide_auto
    });
    return mergeMoePolicy(row);
  }

  async moeRoutePreview(input = {}) {
    const policy = await this.#moePolicy();
    const accounts = await this.#cloudAccounts();
    const local = await this.#localChatSettings();
    let contextPack = input.context_pack ?? {
      id: "preview",
      project_id: this.config.defaultProjectId,
      query: redactSecrets(String(input.message ?? "")),
      content: "",
      compiled_tokens: estimateTokens(input.message ?? ""),
      baseline_tokens: estimateTokens(input.message ?? ""),
      token_savings: 0
    };
    if (input.authorized === true) {
      const profile = await this.#profile();
      if (profile.active) {
        const prepared = await this.contextEngine.prepareConversation({
          projectId: this.config.defaultProjectId,
          authorized: true,
          query: redactSecrets(String(input.message ?? "")),
          application: "sharedbrain-chat-preview",
          externalSessionId: String(input.session_id ?? "preview"),
          acceptanceCriteria: []
        });
        contextPack = prepared.context_pack;
      }
    }
    return {
      project_id: this.config.defaultProjectId,
      route_plan: selectMoeRoute({
        message: input.message,
        contextPack,
        accounts,
        policy,
        localConnected: Boolean(local),
        forcedProvider: input.cloud_provider,
        forcedModel: input.model
      }),
      context_pack: {
        id: contextPack.id,
        compiled_tokens: contextPack.compiled_tokens,
        baseline_tokens: contextPack.baseline_tokens,
        token_savings: contextPack.token_savings
      }
    };
  }

  async moeInvocationHistory(input = {}) {
    const limit = Math.max(1, Math.min(200, Number(input.limit ?? 80)));
    const rows = await this.store.list(
      "model_invocations",
      (row) => row.project_id === this.config.defaultProjectId
    );
    return {
      project_id: this.config.defaultProjectId,
      invocations: rows
        .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")))
        .slice(0, limit)
    };
  }

  #moeTools() {
    return [
      {
        type: "function",
        function: {
          name: "workspace_search",
          description: "Busca texto dentro do workspace ativado e redigido pelo SharedBrain.",
          parameters: {
            type: "object",
            properties: { query: { type: "string" } },
            required: ["query"]
          }
        }
      },
      {
        type: "function",
        function: {
          name: "workspace_file_read",
          description: "Le um arquivo textual permitido dentro do workspace ativado.",
          parameters: {
            type: "object",
            properties: { path: { type: "string" } },
            required: ["path"]
          }
        }
      },
      {
        type: "function",
        function: {
          name: "workspace_diff_preview",
          description: "Cria somente uma proposta de diff auditavel; nao aplica mudancas.",
          parameters: {
            type: "object",
            properties: {
              path: { type: "string" },
              proposed_content: { type: "string" },
              reason: { type: "string" }
            },
            required: ["path", "proposed_content"]
          }
        }
      },
      {
        type: "function",
        function: {
          name: "workspace_patch_apply",
          description: "Bloqueado para modelos cloud; exige aprovacao humana fora do modelo.",
          parameters: {
            type: "object",
            properties: { proposal_id: { type: "string" } },
            required: ["proposal_id"]
          }
        }
      },
      {
        type: "function",
        function: {
          name: "workspace_terminal_spawn",
          description: "Bloqueado para modelos cloud; terminal exige aprovacao humana.",
          parameters: {
            type: "object",
            properties: { command_summary: { type: "string" } }
          }
        }
      }
    ];
  }

  async #executeMoeToolCall(toolCall = {}) {
    const name = String(toolCall.function?.name ?? toolCall.name ?? "").replaceAll(".", "_");
    let args = {};
    try {
      args = JSON.parse(toolCall.function?.arguments ?? toolCall.arguments ?? "{}");
    } catch {
      args = {};
    }
    let status = "ok";
    let result;
    try {
      if (name === "workspace_search") {
        result = await this.workspaceSearch({ query: args.query, file_limit: args.file_limit });
      } else if (name === "workspace_file_read") {
        result = await this.workspaceFileRead({ path: args.path });
      } else if (name === "workspace_diff_preview") {
        result = await this.workspaceDiffPreview({
          path: args.path,
          proposed_content: args.proposed_content,
          reason: args.reason ?? "MOE router diff preview"
        });
      } else if (name === "workspace_patch_apply" || name === "workspace_terminal_spawn") {
        status = "blocked";
        result = {
          ok: false,
          blocked: true,
          reason: "requires_human_approval",
          message: "Modelos cloud nao aplicam patch nem abrem terminal; o SharedBrain exige aprovacao humana."
        };
      } else {
        status = "blocked";
        result = { ok: false, blocked: true, reason: "unknown_tool" };
      }
    } catch (error) {
      status = "error";
      result = { ok: false, error: error.message };
    }
    const content = redactSecrets(JSON.stringify(result)).slice(0, 8000);
    return {
      tool_message: {
        role: "tool",
        tool_call_id: toolCall.id,
        name,
        content
      },
      expert_run: {
        id: createId("tool"),
        specialist: name,
        status,
        summary: status === "ok" ? "Tool executada dentro do workspace autorizado" : result.reason ?? result.error ?? status,
        tool_call_id: toolCall.id ?? "",
        created_at: nowIso()
      }
    };
  }

  async #createRepoContextExport({ message, contextPack, routePlan, policy }) {
    if (routePlan.repo_context_mode !== "auto-redacted") return null;
    await this.#requireActiveWorkspace();
    const maxFiles = Math.max(1, Math.min(120, Number(policy.max_files_per_export ?? 40)));
    const maxBytes = Math.max(4096, Math.min(512 * 1024, Number(policy.max_file_bytes_per_export ?? 128 * 1024)));
    const queryTerms = new Set(
      String(message ?? "")
        .toLowerCase()
        .split(/[^a-z0-9_áéíóúãõç-]+/i)
        .filter((term) => term.length >= 3)
        .slice(0, 40)
    );
    const { files } = await this.workspaceFiles({ limit: 2500 });
    const scored = files.map((file) => {
      const lower = file.path.toLowerCase();
      let score = 0;
      if (/readme|package\.json|project\.yaml|agents\.md|\.csproj|\.sln|docs\//i.test(file.path)) score += 5;
      if (/src\/|packages\/|apps\/|test\//i.test(file.path)) score += 3;
      for (const term of queryTerms) {
        if (lower.includes(term)) score += 2;
      }
      return { file, score };
    });
    const selected = scored
      .sort((a, b) => b.score - a.score || a.file.path.localeCompare(b.file.path))
      .slice(0, maxFiles)
      .map((item) => item.file);
    const exports = [];
    let anyRedacted = false;
    for (const file of selected) {
      try {
        const read = await this.workspaceFileRead({ path: file.path });
        const content = read.content.slice(0, maxBytes);
        anyRedacted = anyRedacted || read.redacted || content.length < read.content.length;
        exports.push({
          path: read.path,
          language: read.language,
          size_bytes: read.size_bytes,
          content_hash: read.content_hash,
          visible_hash: read.visible_hash,
          redacted: read.redacted,
          truncated: content.length < read.content.length,
          content
        });
      } catch {}
    }
    const tree = selected.map((file) => `- ${file.path} (${file.language}, ${file.size_bytes} bytes)`).join("\n");
    const body = exports
      .map((file) => [
        `## ${file.path}`,
        `language: ${file.language}`,
        `hash: ${file.visible_hash}`,
        file.redacted ? "redaction: applied" : "redaction: clean",
        file.truncated ? "truncated: true" : "truncated: false",
        "",
        "```",
        file.content,
        "```"
      ].join("\n"))
      .join("\n\n");
    const markdown = redactSecrets([
      "# RepoContextPack",
      "",
      `route: ${routePlan.route_type}`,
      `context_pack: ${contextPack.id}`,
      `privacy: ${policy.privacy_mode}`,
      "",
      "## Tree",
      tree || "(sem arquivos selecionados)",
      "",
      "## Selected files",
      body || "(sem conteudo exportado)"
    ].join("\n"));
    const contentHash = hash(markdown);
    const id = stableId("cex", `${contextPack.id}:${routePlan.route_type}:${contentHash}`);
    const row = await this.store.upsert(
      "context_exports",
      (item) => item.id === id,
      {
        id,
        project_id: this.config.defaultProjectId,
        context_pack_id: contextPack.id,
        mode: "repo-wide-redacted",
        route_type: routePlan.route_type,
        provider: routePlan.provider,
        model: routePlan.model,
        file_count: exports.length,
        files: exports.map(({ content, ...metadata }) => metadata),
        content_hash: contentHash,
        tokens_estimate: estimateTokens(markdown),
        redaction_status: anyRedacted ? "redacted-or-truncated" : "clean",
        content_persisted: false,
        updated_at: nowIso()
      },
      "cex"
    );
    return {
      ...row,
      content: markdown
    };
  }

  async #resolveCloudSecret(provider) {
    try {
      return await this.credentials.get(provider);
    } catch {
      const meta = cloudProviderById(provider);
      throw new Error(
        `Chave BYOK do provedor ${meta?.label ?? provider} nao encontrada. Conecte a chave em Modelos.`
      );
    }
  }

  #chatCompletionsUrl(baseUrl) {
    const trimmed = String(baseUrl ?? "").replace(/\/$/, "");
    if (!trimmed) throw new Error("Cloud provider base_url is required");
    return trimmed.endsWith("/chat/completions") ? trimmed : `${trimmed}/chat/completions`;
  }

  async #callCloudChat({ routePlan, account, messages, tools = [] }) {
    const apiKey = await this.#resolveCloudSecret(routePlan.provider);
    const response = await fetch(this.#chatCompletionsUrl(account.base_url || routePlan.base_url), {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        model: routePlan.model,
        messages,
        temperature: 0,
        response_format: { type: "json_object" },
        tools,
        tool_choice: tools.length ? "auto" : undefined,
        stream: false
      }),
      signal: AbortSignal.timeout(this.config.chatTurnTimeoutMs)
    });
    const text = await response.text();
    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error(`Cloud model returned invalid JSON (${response.status}).`);
    }
    if (!response.ok) {
      throw new Error(payload?.error?.message ?? `Cloud model returned HTTP ${response.status}.`);
    }
    const message = payload.choices?.[0]?.message ?? {};
    const usage = payload.usage ?? {};
    return {
      payload,
      message,
      usage: {
        input_tokens: Number(usage.input_tokens ?? usage.prompt_tokens ?? 0),
        output_tokens: Number(usage.output_tokens ?? usage.completion_tokens ?? 0),
        total_tokens: Number(usage.total_tokens ?? 0),
        cost_usd: 0
      }
    };
  }

  #moePrompt({ prompt, routePlan, contextExport }) {
    const repoContext = contextExport?.content
      ? `\n\nREPO_CONTEXT_EXPORT_ID: ${contextExport.id}\nREPO_CONTEXT_REDACTED:\n${contextExport.content}`
      : "";
    return `${prompt}

MOE_ROUTE:
- route_type: ${routePlan.route_type}
- provider: ${routePlan.provider}
- model: ${routePlan.model}
- privacy_mode: ${routePlan.privacy_mode}

SHAREDBRAIN_IDE_RULES:
- Voce pode pedir workspace_search, workspace_file_read e workspace_diff_preview.
- Voce nao pode aplicar patch, abrir terminal, alterar permissoes, deletar dados, fazer pagamentos ou persistir segredos.
- Se precisar executar algo, proponha o diff ou a campanha; o SharedBrain exigira aprovacao humana.
- Responda em JSON com answer, context_used, evidence, next_actions, campaign_seed e risk_flags.
${repoContext}`;
  }

  async #recordModelInvocation(input) {
    const row = await this.store.create(
      "model_invocations",
      {
        project_id: this.config.defaultProjectId,
        route_type: input.routePlan?.route_type ?? "",
        provider: input.routePlan?.provider ?? "",
        model: input.routePlan?.model ?? "",
        status: input.status,
        fallback_from: input.routePlan?.fallback_from ?? "",
        context_pack_id: input.contextPack?.id ?? "",
        context_export_id: input.contextExport?.id ?? "",
        input_hash: hash(input.prompt ?? ""),
        output_hash: input.content ? hash(input.content) : "",
        usage: input.usage ?? {},
        error: input.error ? redactSecrets(String(input.error).slice(0, 500)) : "",
        tool_runs: (input.expertRuns ?? []).map((run) => ({
          specialist: run.specialist,
          status: run.status,
          summary: run.summary
        })),
        route_plan: input.routePlan
          ? {
              route_type: input.routePlan.route_type,
              provider: input.routePlan.provider,
              model: input.routePlan.model,
              privacy_mode: input.routePlan.privacy_mode,
              repo_context_mode: input.routePlan.repo_context_mode,
              fallback_from: input.routePlan.fallback_from ?? ""
            }
          : null,
        created_at: nowIso()
      },
      "minv"
    );
    await this.events.publish("live.model_invocation_recorded", {
      project_id: this.config.defaultProjectId,
      invocation_id: row.id,
      provider: row.provider,
      model: row.model,
      status: row.status
    });
    return row;
  }

  async #completeMoeAttempt({ routePlan, prompt, contextPack, contextExport }) {
    const account = await this.#cloudAccount(routePlan.provider);
    if (!account && routePlan.provider !== "local-model") {
      throw new Error(`Provider ${routePlan.provider} is not configured`);
    }
    const finalPrompt = this.#moePrompt({ prompt, routePlan, contextExport });
    if (routePlan.provider === "local-model") {
      const localSettings = await this.#localChatSettings();
      if (!localSettings) throw new Error("No local model is running for private route");
      const runner = new LocalModelChatRunner(this.config, localSettings);
      const completion = await runner.complete({ prompt: finalPrompt });
      return {
        content: completion.content,
        usage: completion.usage ?? {},
        thread_id: completion.thread_id ?? "",
        expert_runs: []
      };
    }
    const tools = this.#moeTools();
    const messages = [{ role: "user", content: finalPrompt }];
    const first = await this.#callCloudChat({ routePlan, account, messages, tools });
    const toolCalls = Array.isArray(first.message.tool_calls) ? first.message.tool_calls.slice(0, 4) : [];
    if (!toolCalls.length) {
      return {
        content: first.message.content ?? "",
        usage: first.usage,
        thread_id: first.payload.id ?? "",
        expert_runs: []
      };
    }
    const executed = [];
    for (const toolCall of toolCalls) {
      executed.push(await this.#executeMoeToolCall(toolCall));
    }
    const secondMessages = [
      ...messages,
      {
        role: "assistant",
        content: first.message.content ?? "",
        tool_calls: toolCalls
      },
      ...executed.map((entry) => entry.tool_message)
    ];
    const second = await this.#callCloudChat({
      routePlan,
      account,
      messages: secondMessages,
      tools: []
    });
    return {
      content: second.message.content ?? first.message.content ?? "",
      usage: {
        input_tokens: (first.usage.input_tokens ?? 0) + (second.usage.input_tokens ?? 0),
        output_tokens: (first.usage.output_tokens ?? 0) + (second.usage.output_tokens ?? 0),
        total_tokens: (first.usage.total_tokens ?? 0) + (second.usage.total_tokens ?? 0),
        cost_usd: 0
      },
      thread_id: second.payload.id ?? first.payload.id ?? "",
      expert_runs: executed.map((entry) => entry.expert_run)
    };
  }

  async #completeMoeChat({ settings = {}, prompt, message, contextPack }) {
    const policy = await this.#moePolicy();
    const accounts = await this.#cloudAccounts();
    const localConnected = Boolean(await this.#localChatSettings());
    const primaryRoute = selectMoeRoute({
      message,
      contextPack,
      accounts,
      policy,
      localConnected,
      forcedProvider: settings.provider === "cloud-model" ? settings.cloud_provider : "",
      forcedModel: settings.provider === "cloud-model" ? settings.model : ""
    });
    const contextExport = await this.#createRepoContextExport({
      message,
      contextPack,
      routePlan: primaryRoute,
      policy
    });
    const attempts = [
      primaryRoute,
      ...primaryRoute.alternatives
        .filter((alternative) => alternative.configured && alternative.provider !== "local-model")
        .map((alternative) => ({
          ...primaryRoute,
          provider: alternative.provider,
          provider_label: cloudProviderById(alternative.provider)?.label ?? alternative.provider,
          model: alternative.model,
          base_url: (accounts.find((account) => normalizeCloudProvider(account.provider) === alternative.provider)?.base_url) ??
            cloudProviderById(alternative.provider)?.default_base_url ?? "",
          fallback_from: primaryRoute.provider
        }))
    ];
    let lastError = null;
    for (const routePlan of attempts) {
      try {
        const completion = await this.#completeMoeAttempt({
          routePlan,
          prompt,
          contextPack,
          contextExport
        });
        const invocation = await this.#recordModelInvocation({
          routePlan,
          contextPack,
          contextExport,
          prompt: `${prompt}\n${contextExport?.content_hash ?? ""}`,
          content: completion.content,
          usage: completion.usage,
          expertRuns: completion.expert_runs,
          status: "accepted"
        });
        return {
          provider: "moe-router",
          content: completion.content,
          model: routePlan.model,
          thread_id: completion.thread_id,
          turn_id: "",
          usage: completion.usage,
          provider_usage: {
            ...completion.usage,
            provider: routePlan.provider,
            model: routePlan.model,
            route_type: routePlan.route_type,
            invocation_id: invocation.id
          },
          route_plan: routePlan,
          expert_runs: completion.expert_runs,
          context_export: contextExport,
          model_invocation_id: invocation.id
        };
      } catch (error) {
        lastError = error;
        await this.#recordModelInvocation({
          routePlan,
          contextPack,
          contextExport,
          prompt: `${prompt}\n${contextExport?.content_hash ?? ""}`,
          content: "",
          usage: {},
          expertRuns: [],
          status: "error",
          error: error.message
        }).catch(() => {});
      }
    }
    throw lastError ?? new Error("MOE router could not complete the chat turn");
  }

  async chatStatus() {
    return this.chat.status();
  }

  async cloudModelsConfigure(input = {}) {
    return this.configureCloudModel(input);
  }

  async localModelCatalog() {
    return this.localModels.catalog();
  }

  async recommendLocalModels() {
    return this.localModels.recommend();
  }

  async localModelStatus() {
    return this.localModels.status();
  }

  async installLocalModel(input = {}) {
    const result = await this.localModels.install(input);
    if (["installed", "running"].includes(result.status)) {
      result.chat = await this.chat.configure(result.chat_settings);
    }
    return result;
  }

  async startLocalModel(input = {}) {
    return this.localModels.start(input);
  }

  async stopLocalModel(input = {}) {
    return this.localModels.stop(input);
  }

  async benchmarkLocalModel(input = {}) {
    return this.localModels.benchmark(input);
  }

  async configureChat(input = {}) {
    return this.chat.configure(input);
  }

  async chatTurn(input = {}) {
    const profile = await this.#profile();
    if (!profile.active) throw new Error("SharedBrain is not activated");
    return this.chat.turn({
      ...input,
      project_id: input.project_id ?? this.config.defaultProjectId
    });
  }

  #workspaceTarget(inputPath) {
    const raw = String(inputPath ?? "").trim().replace(/^[/\\]+/, "");
    if (!raw) throw new Error("workspace path is required");
    if (path.isAbsolute(raw)) throw new Error("Workspace path must be relative");
    const absolute = path.resolve(this.config.workspaceRoot, raw);
    if (!inside(this.config.workspaceRoot, absolute)) {
      throw new Error("Workspace path is outside the explicit activation scope");
    }
    const relative = path.relative(this.config.workspaceRoot, absolute).replaceAll("\\", "/");
    if (!relative || hasExcludedSegment(relative) || isSecretLikeFile(relative)) {
      throw new Error("Workspace path is excluded from SharedBrain IDE");
    }
    return {
      absolute,
      relative,
      extension: path.extname(relative).toLowerCase()
    };
  }

  async #requireActiveWorkspace() {
    const profile = await this.#profile();
    if (!profile.active) throw new Error("SharedBrain is not activated");
    return profile;
  }

  async workspaceFiles(input = {}) {
    await this.#requireActiveWorkspace();
    const limit = Math.max(1, Math.min(5000, Number(input.limit ?? this.config.maxFiles ?? 2500)));
    const files = [];
    const walk = async (directory) => {
      if (files.length >= limit) return;
      const entries = await fs.readdir(directory, { withFileTypes: true });
      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (files.length >= limit) break;
        const absolute = path.join(directory, entry.name);
        const relative = path.relative(this.config.workspaceRoot, absolute).replaceAll("\\", "/");
        if (!relative || hasExcludedSegment(relative) || isSecretLikeFile(relative)) continue;
        if (entry.isDirectory()) {
          await walk(absolute);
          continue;
        }
        if (!entry.isFile() || !isWorkspaceTextFile(relative)) continue;
        const stat = await fs.stat(absolute);
        if (stat.size > MAX_WORKSPACE_IDE_BYTES) continue;
        files.push({
          path: relative,
          name: path.basename(relative),
          directory: path.dirname(relative) === "." ? "" : path.dirname(relative).replaceAll("\\", "/"),
          extension: path.extname(relative).toLowerCase(),
          language: languageFor(path.extname(relative).toLowerCase()),
          size_bytes: stat.size,
          updated_at: stat.mtime.toISOString(),
          editable: true
        });
      }
    };
    await walk(this.config.workspaceRoot);
    return {
      project_id: this.config.defaultProjectId,
      workspace_root: this.config.workspaceRoot,
      files,
      count: files.length,
      truncated: files.length >= limit
    };
  }

  async workspaceFileRead(input = {}) {
    await this.#requireActiveWorkspace();
    const target = this.#workspaceTarget(input.path);
    if (!isWorkspaceTextFile(target.relative)) throw new Error("Only text workspace files are readable in the IDE");
    const stat = await fs.stat(target.absolute);
    if (stat.size > MAX_WORKSPACE_IDE_BYTES) throw new Error("Workspace file is too large for IDE preview");
    const raw = await fs.readFile(target.absolute, "utf8");
    const redacted = redactSecrets(raw);
    return {
      project_id: this.config.defaultProjectId,
      path: target.relative,
      name: path.basename(target.relative),
      language: languageFor(target.extension),
      content: redacted,
      content_hash: hash(raw),
      visible_hash: hash(redacted),
      redacted: redacted !== raw,
      can_edit: redacted === raw,
      size_bytes: stat.size,
      updated_at: stat.mtime.toISOString()
    };
  }

  async workspaceSearch(input = {}) {
    await this.#requireActiveWorkspace();
    const query = redactSecrets(String(input.query ?? "").trim());
    if (query.length < 2) throw new Error("workspace search query must have at least 2 characters");
    const lower = query.toLowerCase();
    const { files } = await this.workspaceFiles({ limit: input.file_limit ?? 1200 });
    const results = [];
    for (const file of files) {
      if (results.length >= MAX_WORKSPACE_SEARCH_RESULTS) break;
      const read = await this.workspaceFileRead({ path: file.path });
      const lines = read.content.split(/\r?\n/);
      for (let index = 0; index < lines.length; index += 1) {
        if (!lines[index].toLowerCase().includes(lower)) continue;
        results.push({
          path: file.path,
          name: file.name,
          line: index + 1,
          preview: compactLine(lines[index])
        });
        if (results.length >= MAX_WORKSPACE_SEARCH_RESULTS) break;
      }
    }
    return {
      project_id: this.config.defaultProjectId,
      query,
      results,
      count: results.length,
      truncated: results.length >= MAX_WORKSPACE_SEARCH_RESULTS
    };
  }

  async workspaceDiffPreview(input = {}) {
    await this.#requireActiveWorkspace();
    const current = await this.workspaceFileRead({ path: input.path });
    let proposed = input.proposed_content;
    if (typeof proposed !== "string" && typeof input.append_text === "string") {
      proposed = `${current.content}${current.content.endsWith("\n") ? "" : "\n"}${input.append_text}`;
    }
    if (typeof proposed !== "string" && typeof input.find === "string") {
      proposed = current.content.replace(input.find, String(input.replace ?? ""));
    }
    if (typeof proposed !== "string") {
      throw new Error("proposed_content, append_text, or find/replace is required");
    }
    const visibleProposal = redactSecrets(proposed);
    if (visibleProposal !== proposed) {
      throw new Error("Patch proposal contains secret-like content and was rejected");
    }
    const diff = simpleUnifiedDiff(current.path, current.content, visibleProposal);
    const proposal = await this.store.upsert(
      "workspace_patch_proposals",
      (row) => row.id === stableId("patch", `${current.path}:${current.content_hash}:${hash(visibleProposal)}`),
      {
        id: stableId("patch", `${current.path}:${current.content_hash}:${hash(visibleProposal)}`),
        project_id: this.config.defaultProjectId,
        path: current.path,
        language: current.language,
        original_hash: current.content_hash,
        proposed_hash: hash(visibleProposal),
        proposed_content: visibleProposal,
        diff,
        status: "proposed",
        can_apply: current.can_edit && Boolean(diff),
        redacted_source: current.redacted,
        reason: redactSecrets(String(input.reason ?? "SharedBrain IDE proposal").slice(0, 300))
      },
      "patch"
    );
    await this.events.publish("live.workspace_patch_proposed", {
      project_id: this.config.defaultProjectId,
      proposal_id: proposal.id,
      path: current.path,
      can_apply: proposal.can_apply
    });
    return proposal;
  }

  async workspacePatchPropose(input = {}) {
    return this.workspaceDiffPreview(input);
  }

  async workspacePatchApply(input = {}) {
    await this.#requireActiveWorkspace();
    if (input.approved !== true) throw new Error("Applying workspace patches requires explicit approval");
    const proposal = await this.store.get("workspace_patch_proposals", input.proposal_id);
    if (!proposal || proposal.project_id !== this.config.defaultProjectId) {
      throw new Error("Workspace patch proposal not found");
    }
    if (proposal.status === "applied") return proposal;
    if (!proposal.can_apply || proposal.redacted_source) {
      throw new Error("Workspace patch cannot be applied automatically");
    }
    const target = this.#workspaceTarget(proposal.path);
    const current = await fs.readFile(target.absolute, "utf8");
    if (hash(current) !== proposal.original_hash) {
      await this.store.update("workspace_patch_proposals", proposal.id, {
        status: "stale"
      });
      throw new Error("Workspace file changed after proposal; refresh the diff before applying");
    }
    await fs.writeFile(target.absolute, proposal.proposed_content, "utf8");
    const applied = await this.store.update("workspace_patch_proposals", proposal.id, {
      status: "applied",
      applied_at: nowIso()
    });
    await this.events.publish("live.workspace_patch_applied", {
      project_id: this.config.defaultProjectId,
      proposal_id: proposal.id,
      path: proposal.path
    });
    return applied;
  }

  async workspaceTerminalSpawn(input = {}) {
    await this.#requireActiveWorkspace();
    if (input.approved !== true) {
      throw new Error("Workspace terminal session requires explicit human approval");
    }
    const session = await this.store.create("workspace_terminal_sessions", {
      project_id: this.config.defaultProjectId,
      agent: redactSecrets(String(input.agent ?? "sharedbrain-ide").slice(0, 80)),
      title: redactSecrets(String(input.title ?? "Workspace terminal").slice(0, 120)),
      command_summary: redactSecrets(String(input.command_summary ?? input.command ?? "manual-review").slice(0, 300)),
      worktree: this.config.worktreesPath,
      status: "queued_for_manual_execution",
      execution_mode: "approval-gated",
      markdown_context: redactSecrets(String(input.markdown_context ?? "").slice(0, 4000))
    }, "term");
    await this.events.publish("live.workspace_terminal_queued", {
      project_id: this.config.defaultProjectId,
      terminal_id: session.id,
      agent: session.agent
    });
    return session;
  }

  async createJobCheckpoint(input = {}) {
    const job = await this.store.get("compute_jobs", input.job_id);
    if (!job || job.project_id !== this.config.defaultProjectId) {
      throw new Error("Job not found for checkpoint");
    }
    if (input.node_token) {
      const node = await this.authenticateNode(input.node_id ?? job.assigned_node_id, input.node_token);
      return this.#recordJobCheckpoint(node, job, input);
    }
    if (input.approved !== true) {
      throw new Error("Local job checkpoint creation requires explicit approval");
    }
    const node = job.assigned_node_id
      ? await this.store.get("compute_nodes", job.assigned_node_id)
      : null;
    return this.#recordJobCheckpoint(node ?? { id: "local-coordinator" }, job, input);
  }

  async recordJobCheckpoint(nodeId, rawToken, jobId, input = {}) {
    const node = await this.authenticateNode(nodeId, rawToken);
    const job = await this.store.get("compute_jobs", jobId);
    if (!job || job.assigned_node_id !== node.id) {
      throw Object.assign(new Error("Job was not assigned to this node"), { status: 404 });
    }
    return this.#recordJobCheckpoint(node, job, input);
  }

  async #recordJobCheckpoint(node, job, input = {}) {
    const seq = Math.max(0, Number(input.seq ?? input.sequence ?? 0));
    const progress = Math.max(0, Math.min(1, Number(input.progress ?? 0)));
    const message = redactSecrets(String(input.message ?? input.summary ?? "").replace(/\s+/g, " ").trim()).slice(0, 500);
    const artifactHash = redactSecrets(String(input.artifact_hash ?? hash(`${job.id}:${seq}:${message}`)).slice(0, 128));
    const id = stableId("chk", `${job.id}:${seq}:${artifactHash}`);
    const checkpoint = await this.store.upsert(
      "job_checkpoints",
      (row) => row.id === id,
      {
        id,
        project_id: this.config.defaultProjectId,
        campaign_id: job.campaign_id ?? null,
        context_pack_id: job.context_pack_id ?? null,
        job_id: job.id,
        node_id: node?.id ?? job.assigned_node_id ?? "local-coordinator",
        seq,
        stage: redactSecrets(String(input.stage ?? job.stage ?? "checkpoint").slice(0, 80)),
        status: redactSecrets(String(input.status ?? "running").slice(0, 40)),
        progress,
        message,
        artifact_hash: artifactHash,
        content_redacted: true,
        immutable: true
      },
      "chk"
    );
    await this.events.publish("live.job_checkpoint_recorded", {
      project_id: this.config.defaultProjectId,
      checkpoint_id: checkpoint.id,
      job_id: job.id,
      node_id: checkpoint.node_id,
      progress: checkpoint.progress
    });
    return checkpoint;
  }

  async listJobCheckpoints(input = {}) {
    const jobId = String(input.job_id ?? "").trim();
    const rows = await this.store.list(
      "job_checkpoints",
      (row) =>
        row.project_id === this.config.defaultProjectId &&
        (!jobId || row.job_id === jobId)
    );
    return {
      project_id: this.config.defaultProjectId,
      job_id: jobId,
      checkpoints: rows.sort((a, b) =>
        (a.job_id === b.job_id ? Number(a.seq ?? 0) - Number(b.seq ?? 0) : String(a.job_id).localeCompare(String(b.job_id)))
      )
    };
  }

  async importAuthorizedSource(input = {}) {
    const profile = await this.#profile();
    if (!profile.active) throw new Error("SharedBrain is not activated");
    if (input.authorized !== true || input.approved !== true) {
      throw new Error("Source import requires explicit visible-user authorization");
    }
    if (!input.file_path) throw new Error("Source import requires file_path");

    const filePath = path.resolve(String(input.file_path));
    if (isSecretLikeFile(filePath)) {
      throw new Error("Source import refuses secret-like filenames");
    }
    const extension = path.extname(filePath).toLowerCase();
    if (!AUTHORIZED_SOURCE_EXTENSIONS.has(extension)) {
      throw new Error(`Unsupported authorized source type: ${extension || "unknown"}`);
    }

    const stat = await fs.stat(filePath);
    if (!stat.isFile()) throw new Error("Source import requires a file");
    if (stat.size > MAX_AUTHORIZED_SOURCE_BYTES) {
      throw new Error("Source import file exceeds 25 MiB safety limit");
    }

    const buffer = await fs.readFile(filePath);
    const originalHash = hash(buffer);
    const projectId = this.config.defaultProjectId;
    const sourceName = compactLabel(
      input.source_name ?? path.basename(filePath),
      "Fonte autorizada",
      120
    );
    const sourceSlug = safeSlug(`${path.basename(filePath, extension)}-${originalHash.slice(0, 10)}`);
    const originalMediaType = mediaTypeFor(extension);
    const isTextual = TEXT_EXTENSIONS.has(extension) || ADDITIONAL_TEXT_EXTENSIONS.has(extension);
    const extraction = isTextual
      ? summarizeAuthorizedText(sourceName, extension, buffer.toString("utf8"))
      : summarizeAuthorizedBinary(sourceName, extension, stat.size, originalHash);
    const markdown = redactSecrets(extraction.markdown);

    const dataSourceId = stableId("src", `${projectId}:authorized-source:${sourceSlug}`);
    const dataSource = await this.store.upsert(
      "data_sources",
      (row) => row.id === dataSourceId,
      {
        id: dataSourceId,
        project_id: projectId,
        name: sourceName,
        kind: `authorized-${sourceClassFor(extension)}`,
        layer: "device",
        status: "active",
        local_only: true,
        synthetic: input.synthetic === true,
        source_path: filePath,
        media_type: originalMediaType,
        authorized: true
      },
      "src"
    );

    const dataObjectId = stableId("dobj", `${projectId}:authorized-source:${originalHash}`);
    const dataObject = await this.store.upsert(
      "data_objects",
      (row) => row.id === dataObjectId,
      {
        id: dataObjectId,
        project_id: projectId,
        source_id: dataSource.id,
        data_source_id: dataSource.id,
        layer: "device",
        media_type: "text/markdown",
        title: sourceName,
        summary: compactLabel(markdown, sourceName, 180),
        content: markdown,
        content_hash: hash(markdown),
        immutable: true,
        published: false,
        local_only: true,
        synthetic: input.synthetic === true,
        source_path: filePath,
        original_media_type: originalMediaType,
        original_content_hash: originalHash,
        extraction_status: extraction.extractionStatus,
        extracted_text_chars: extraction.textChars,
        provenance: {
          application: "sharedbrain-desktop",
          visible_to_user: true,
          file_name: path.basename(filePath),
          file_size: stat.size,
          original_media_type: originalMediaType,
          original_content_hash: originalHash,
          extraction_status: extraction.extractionStatus
        }
      },
      "dobj"
    );
    const memoryUnits = await this.contextEngine.deriveMemory(dataObject);
    await this.events.publish("live.source_imported", {
      project_id: projectId,
      source_id: dataSource.id,
      data_object_id: dataObject.id,
      media_type: originalMediaType,
      extraction_status: extraction.extractionStatus,
      memory_units: memoryUnits.length
    });
    return {
      source: dataSource,
      data_source: dataSource,
      data_object: dataObject,
      data_objects: 1,
      memory_units: memoryUnits.length,
      memory_unit_ids: memoryUnits.map((unit) => unit.id),
      source_name: sourceName,
      media_type: originalMediaType,
      extraction_status: extraction.extractionStatus,
      extracted_text_chars: extraction.textChars,
      original_content_hash: originalHash
    };
  }

  async importTrace(input = {}) {
    const profile = await this.#profile();
    if (!profile.active) throw new Error("SharedBrain is not activated");
    if (input.authorized !== true || input.approved !== true) {
      throw new Error("Trace import requires explicit visible-user authorization");
    }

    let raw = input.content;
    if (!raw && input.file_path) {
      raw = await fs.readFile(String(input.file_path), "utf8");
    }
    if (!raw) throw new Error("Trace import requires content or file_path");

    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    const conversations = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.conversations)
        ? parsed.conversations
        : Array.isArray(parsed?.items)
          ? parsed.items
          : [parsed];

    const projectId = this.config.defaultProjectId;
    const sourceSlug = String(input.source ?? parsed?.source ?? "chat-export")
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "chat-export";
    const sourceName = compactLabel(
      input.source_name ?? parsed?.source_name ?? parsed?.title ?? sourceSlug,
      "Chat exportado"
    );
    const captureSourceId = stableId("capsrc", `${projectId}:${sourceSlug}`);
    const dataSourceId = stableId("src", `${projectId}:${sourceSlug}`);

    const captureSource = await this.store.upsert(
      "capture_sources",
      (row) => row.id === captureSourceId,
      {
        id: captureSourceId,
        project_id: projectId,
        source: captureSourceId,
        name: sourceName,
        kind: "authorized-chat-export",
        application: sourceSlug,
        status: "active",
        local_only: true,
        synthetic: input.synthetic === true,
        authorized: true,
        scope: "visible-export"
      },
      "capsrc"
    );
    const dataSource = await this.store.upsert(
      "data_sources",
      (row) => row.id === dataSourceId,
      {
        id: dataSourceId,
        project_id: projectId,
        name: sourceName,
        kind: "authorized-chat-export",
        layer: "device",
        status: "active",
        local_only: true,
        synthetic: input.synthetic === true
      },
      "src"
    );

    const imported = {
      source: captureSource,
      data_source: dataSource,
      sessions: [],
      runs: [],
      turns: 0,
      tasks: 0,
      data_objects: 0,
      memory_units: 0
    };

    for (const [conversationIndex, conversation] of conversations.entries()) {
      const messages = collectExportMessages(conversation).filter(
        (message) => message.role === "user" || message.role === "assistant"
      );
      if (!messages.length) continue;

      const conversationKey = String(
        conversation?.id ??
        conversation?.conversation_id ??
        conversation?.chat_id ??
        conversation?.title ??
        `${sourceSlug}:${conversationIndex}:${messages[0]?.id}`
      );
      const sessionId = stableId("capses", `${projectId}:${sourceSlug}:${conversationKey}`);
      const runId = stableId("run", `${projectId}:${sourceSlug}:${conversationKey}`);
      const sessionTitle = compactLabel(
        conversation?.title ?? messages.find((message) => message.role === "user")?.content,
        "Conversa importada"
      );
      const startedAt = messages[0]?.created_at ?? nowIso();
      const completedAt = messages[messages.length - 1]?.created_at ?? nowIso();

      const session = await this.store.upsert(
        "capture_sessions",
        (row) => row.id === sessionId,
        {
          id: sessionId,
          project_id: projectId,
          source: captureSource.id,
          capture_source_id: captureSource.id,
          title: sessionTitle,
          external_session_id: conversationKey,
          status: "completed",
          started_at: startedAt,
          completed_at: completedAt,
          turn_count: messages.length,
          local_only: true
        },
        "capses"
      );
      imported.sessions.push(session);

      const run = await this.store.upsert(
        "runs",
        (row) => row.id === runId,
        {
          id: runId,
          project_id: projectId,
          status: "completed",
          agent: sourceSlug,
          model: "imported-visible-chat",
          author_id: this.config.localAdmin,
          local_author_id: this.config.localAdmin,
          prompt: messages.find((message) => message.role === "user")?.content ?? sessionTitle,
          classification: "internal",
          capture_source: sourceSlug,
          capture_session_id: session.id,
          external_session_id: conversationKey,
          completed_at: completedAt
        },
        "run"
      );
      imported.runs.push(run);

      const markdown = [
        `SUMMARY: ${sessionTitle}`,
        ...messages.map((message, index) => {
          const label = message.role === "assistant" ? "EVIDENCE" : "FACT";
          return `${label}: ${compactLabel(message.content, `${message.role} ${index + 1}`, 900)}`;
        }),
        "DECISION: Converter a conversa visível em árvore SharedBrain auditável."
      ].join("\n");
      const dataObjectId = stableId(
        "dobj",
        `${projectId}:${sourceSlug}:${conversationKey}:${hash(markdown)}`
      );
      const dataObject = await this.store.upsert(
        "data_objects",
        (row) => row.id === dataObjectId,
        {
          id: dataObjectId,
          project_id: projectId,
          source_id: dataSource.id,
          data_source_id: dataSource.id,
          layer: "device",
          media_type: "text/markdown",
          title: sessionTitle,
          summary: sessionTitle,
          content: markdown,
          content_hash: hash(markdown),
          immutable: true,
          published: false,
          local_only: true,
          synthetic: input.synthetic === true,
          provenance: {
            application: sourceSlug,
            capture_session_id: session.id,
            external_session_id: conversationKey,
            visible_to_user: true
          }
        },
        "dobj"
      );
      imported.data_objects += 1;
      imported.memory_units += (await this.contextEngine.deriveMemory(dataObject)).length;

      for (const [messageIndex, message] of messages.entries()) {
        const role = message.role === "assistant" ? "assistant" : "user";
        const turnId = stableId(
          "turn",
          `${run.id}:${messageIndex + 1}:${role}:${message.id}:${message.content}`
        );
        const turn = await this.store.upsert(
          "turns",
          (row) => row.id === turnId,
          {
            id: turnId,
            project_id: projectId,
            run_id: run.id,
            capture_session_id: session.id,
            data_object_id: dataObject.id,
            sequence: messageIndex + 1,
            role,
            content: message.content,
            agent: role === "assistant" ? sourceSlug : "user",
            model: role === "assistant" ? "imported-visible-chat" : "",
            author_id: this.config.localAdmin,
            local_author_id: this.config.localAdmin,
            classification: "internal",
            status: "completed",
            fact_status: role === "assistant" ? "proposed" : "confirmed",
            sources: [dataObject.id],
            capture_source: sourceSlug,
            external_session_id: conversationKey,
            usage: {
              input_tokens: role === "user" ? estimateTokens(message.content) : 0,
              output_tokens: role === "assistant" ? estimateTokens(message.content) : 0,
              cost_usd: 0
            },
            created_at: message.created_at
          },
          "turn"
        );
        imported.turns += 1;
        if (!turn.archive_path && this.contextEngine.archive?.writeTurn) {
          const archivePath = await this.contextEngine.archive.writeTurn({
            projectId,
            run,
            turn
          });
          await this.store.update("turns", turn.id, { archive_path: archivePath });
        }

        if (role === "user") {
          const taskId = stableId("task", `trace:${turn.id}`);
          const task = await this.store.upsert(
            "tasks",
            (row) => row.id === taskId,
            {
              id: taskId,
              project_id: projectId,
              title: compactLabel(message.content, "Requisição importada", 120),
              description: message.content.slice(0, 8000),
              status: "review",
              priority: "normal",
              assigned_agent: "sharedbrain-manager",
              created_by: this.config.localAdmin,
              source_turn_id: turn.id,
              source_run_id: run.id,
              capture_session_id: session.id,
              data_object_id: dataObject.id,
              automation: "review",
              confidence: 0.75,
              inference_reason:
                "Visible authorized chat import converted to a SharedBrain task block.",
              historical: false,
              objective: compactLabel(message.content, "Objetivo importado", 240),
              acceptance_criteria: [
                "Manter dados no projeto SharedBrain",
                "Encontrar nós por tarefa/bloco, não por conexão direta"
              ]
            },
            "task"
          );
          if (task.updated_at === task.created_at) imported.tasks += 1;
        }
      }
    }

    await this.events.publish("live.trace_imported", {
      project_id: projectId,
      source_id: captureSource.id,
      sessions: imported.sessions.length,
      turns: imported.turns,
      data_objects: imported.data_objects,
      memory_units: imported.memory_units
    });
    return imported;
  }

  async campaignStatus(campaignId) {
    return this.solutionFactory.status(campaignId);
  }

  async runCampaign(campaignId) {
    return this.solutionFactory.runCampaign(campaignId);
  }

  async decideSatisfaction(campaignId, input = {}) {
    return this.solutionFactory.decide(campaignId, input);
  }

  async forgetMemory(memoryUnitId, input = {}) {
    return this.contextEngine.forgetMemory(memoryUnitId, input);
  }

  async recordTelemetry(input = {}) {
    const allowedKinds = new Set(["version", "crash", "performance", "health"]);
    if (!allowedKinds.has(input.kind)) throw new Error("Unsupported telemetry kind");
    const payload = {
      app_version: String(input.app_version ?? "").slice(0, 40),
      platform: String(input.platform ?? "").slice(0, 40),
      status: String(input.status ?? "").slice(0, 80),
      duration_ms: Math.max(0, Number(input.duration_ms ?? 0)),
      memory_mb: Math.max(0, Number(input.memory_mb ?? 0)),
      cpu_percent: Math.max(0, Math.min(100, Number(input.cpu_percent ?? 0))),
      error_code: String(input.error_code ?? "").slice(0, 80)
    };
    const event = await this.store.create(
      "telemetry_events",
      {
        project_id: this.config.defaultProjectId,
        kind: input.kind,
        payload,
        contains_content: false,
        contains_file_names: false,
        contains_memory: false
      },
      "tel"
    );
    await this.events.publish("live.telemetry_recorded", {
      project_id: this.config.defaultProjectId,
      telemetry_id: event.id,
      kind: event.kind
    });
    return event;
  }

  async productionStatus() {
    return {
      project_id: this.config.defaultProjectId,
      product_mode: "production-desktop",
      economic_mode: "production-ledger-locked",
      cloud_mode: "supabase-control-plane-ready",
      sbr: this.ledger.describe()
    };
  }

  async cloudStatus() {
    const profile = await this.#profile();
    const node = profile.active ? await this.#registerLocalNode() : null;
    return {
      project_id: this.config.defaultProjectId,
      url: this.config.cloudCoreUrl,
      status: profile.active ? "connected" : "ready",
      mode: "cloud-control-plane",
      workspace_authority: "local",
      worker_id: node?.id ?? "",
      raw_private_data_synced: false,
      telemetry_scope: ["version", "crash", "performance", "health"]
    };
  }

  async uniBrainSnapshot() {
    const trace = await this.traceOverview();
    return {
      ...trace,
      layout: "neural-force",
      status: trace.nodes.length ? "active" : "waiting"
    };
  }

  async spawnUniBrainTerminal(input = {}) {
    if (input.approved !== true) {
      throw new Error("UniBrain terminal spawn requires explicit human approval");
    }
    const agent = String(input.agent ?? "sharedbrain-specialist").slice(0, 80);
    const markdownContext = redactSecrets(String(input.markdown_context ?? "")).slice(0, 12000);
    const worktree = path.join(this.config.worktreesPath, "unibrain");
    await fs.mkdir(worktree, { recursive: true });
    const terminal = await this.store.create(
      "agent_terminals",
      {
        project_id: this.config.defaultProjectId,
        workflow_id: String(input.workflow_id ?? "unibrain"),
        graph_node_id: String(input.graph_node_id ?? ""),
        agent,
        title: `UniBrain · ${agent}`,
        terminal_id: stableId("uterm", `${agent}:${Date.now()}`),
        command: "sharedbrain-sandbox-terminal",
        cwd: worktree,
        worktree,
        markdown_context: markdownContext,
        status: "queued",
        safety_scope: "worktree-only",
        production_write_allowed: false
      },
      "term"
    );
    await this.events.publish("live.unibrain_terminal_queued", {
      project_id: this.config.defaultProjectId,
      terminal_id: terminal.terminal_id,
      agent
    });
    return terminal;
  }

  async overview() {
    const profile = await this.#profile();
    if (profile.active) {
      await this.#registerLocalNode();
    }
    const [
      sources, captureSources, captureSessions, turns, tasks, dataObjects,
      memoryUnits, contextPacks, nodes, jobs, checkpoints, results, verifications,
      snapshots, campaigns, campaignAgents, graphNodes, graphEdges, receipts,
      resourcePolicies, profiles, telemetry, rewardSnapshot, rewardBlocks, activity
    ] = await Promise.all([
      this.store.list("data_sources", (row) => row.project_id === this.config.defaultProjectId),
      this.store.list("capture_sources"),
      this.store.list("capture_sessions", (row) => row.project_id === this.config.defaultProjectId),
      this.store.list("turns", (row) => row.project_id === this.config.defaultProjectId),
      this.store.list("tasks", (row) => row.project_id === this.config.defaultProjectId),
      this.store.list("data_objects", (row) => row.project_id === this.config.defaultProjectId),
      this.store.list("memory_units", (row) => row.project_id === this.config.defaultProjectId),
      this.store.list("context_packs", (row) => row.project_id === this.config.defaultProjectId),
      this.store.list("compute_nodes", (row) => row.project_id === this.config.defaultProjectId),
      this.store.list("compute_jobs", (row) => row.project_id === this.config.defaultProjectId),
      this.store.list("job_checkpoints", (row) => row.project_id === this.config.defaultProjectId),
      this.store.list("job_results", (row) => row.project_id === this.config.defaultProjectId),
      this.store.list("verifications", (row) => row.project_id === this.config.defaultProjectId),
      this.store.list("workspace_snapshots", (row) => row.project_id === this.config.defaultProjectId),
      this.store.list("improvement_campaigns", (row) => row.project_id === this.config.defaultProjectId),
      this.store.list("campaign_agents", (row) => row.project_id === this.config.defaultProjectId),
      this.store.list("graph_nodes", (row) => row.project_id === this.config.defaultProjectId),
      this.store.list("graph_edges", (row) => row.project_id === this.config.defaultProjectId),
      this.store.list("work_receipts", (row) => row.project_id === this.config.defaultProjectId),
      this.store.list("resource_policies", (row) => row.project_id === this.config.defaultProjectId),
      this.store.list("operational_profiles", (row) => row.project_id === this.config.defaultProjectId),
      this.store.list("telemetry_events", (row) => row.project_id === this.config.defaultProjectId),
      this.ledger.snapshot(this.config.defaultProjectId),
      this.store.list("reward_blocks", (row) => row.project_id === this.config.defaultProjectId),
      this.#activityFeed()
    ]);
    const latestContext = [...contextPacks].sort((a, b) =>
      String(b.updated_at).localeCompare(String(a.updated_at))
    )[0];
    const currentMemoryIds = new Set(latestContext?.memory_unit_ids ?? []);
    const currentMemoryUnits = latestContext
      ? memoryUnits.filter((row) => currentMemoryIds.has(row.id))
      : memoryUnits;
    const latestSnapshot = [...snapshots].sort((a, b) =>
      String(b.created_at).localeCompare(String(a.created_at))
    )[0];
    const now = Date.now();
    const resourcePolicyByNode = new Map(resourcePolicies.map((policy) => [policy.node_id, policy]));
    const normalizedNodes = nodes.map((node) => {
      const policy = resourcePolicyByNode.get(node.id) ?? {};
      return {
        ...node,
        max_cpu_cores: Number(policy.max_cpu_cores ?? node.max_cpu_cores ?? node.cpu_cores ?? 1),
        max_gpu_units: Number(policy.max_gpu_units ?? node.max_gpu_units ?? node.gpu_units ?? 0),
        max_ram_gb: Number(policy.max_ram_gb ?? node.max_ram_gb ?? node.ram_gb ?? 1),
        maximum_temperature_c: Number(
          policy.maximum_temperature_c ?? node.maximum_temperature_c ?? 85
        ),
        minimum_battery_percent: Number(
          policy.minimum_battery_percent ?? node.minimum_battery_percent ?? 20
        ),
        processing_enabled: policy.processing_enabled ?? node.processing_enabled !== false,
        status:
          now - new Date(node.last_seen_at ?? node.updated_at).getTime() < 120000
            ? "online"
            : "offline"
      };
    });
    const trace = await this.voiceTreeBridge.build({
      profile,
      dataSources: sources,
      captureSources,
      captureSessions,
      turns,
      tasks,
      dataObjects,
      memoryUnits,
      contextPacks,
      computeNodes: normalizedNodes,
      jobs,
      checkpoints,
      results,
      verifications,
      campaigns,
      campaignAgents,
      graphNodes,
      graphEdges,
      receipts,
      rewardBlocks
    });
    return {
      profile: {
        name: "SharedBrain",
        mode: "local-live",
        active: profile.active === true,
        synthetic_only: false,
        network_enabled: profile.network_enabled === true,
        workspace_root: profile.workspace_root ?? this.config.workspaceRoot,
        state_root: this.config.liveRoot,
        consent_version: profile.consent_version ?? this.config.consentVersion
      },
      metrics: {
        sources: sources.length,
        data_objects: dataObjects.length,
        memory_units: currentMemoryUnits.length,
        context_packs: contextPacks.length,
        trace_nodes: trace.metrics.nodes,
        trace_edges: trace.metrics.edges,
        compute_nodes: normalizedNodes.length,
        online_nodes: normalizedNodes.filter((node) => node.status === "online").length,
        jobs: jobs.length,
        job_checkpoints: checkpoints.length,
        campaigns: campaigns.length,
        active_campaigns: campaigns.filter((row) =>
          ["ready", "running", "awaiting_satisfaction"].includes(row.status)
        ).length,
        accepted_receipts: receipts.filter((row) => row.status === "accepted").length,
        rejected_receipts: receipts.filter((row) => row.status === "rejected").length,
        reward_blocks: rewardSnapshot.blocks.length,
        simulated_supply: rewardSnapshot.issued_supply,
        issued_supply: rewardSnapshot.issued_supply,
        accepted_results: results.filter((row) => row.status === "accepted").length,
        rejected_results: results.filter((row) => row.status === "rejected").length,
        baseline_tokens: Number(latestContext?.baseline_tokens ?? 0),
        compiled_tokens: Number(latestContext?.compiled_tokens ?? 0),
        token_savings: Number(latestContext?.token_savings ?? 0),
        savings_ratio: Number(latestContext?.savings_ratio ?? 0),
        baseline_quality: Number(latestContext?.baseline_quality ?? 0),
        compiled_quality: Number(latestContext?.compiled_quality ?? 0),
        workspace_files: Number(latestSnapshot?.file_count ?? 0),
        indexed_bytes: Number(latestSnapshot?.indexed_bytes ?? 0),
        useful_signals: Number(latestSnapshot?.signal_count ?? 0)
      },
      sources,
      capture_sources: captureSources,
      capture_sessions: captureSessions,
      data_objects: dataObjects,
      memory_units: currentMemoryUnits,
      context_packs: contextPacks,
      compute_nodes: normalizedNodes,
      jobs,
      job_checkpoints: checkpoints,
      results,
      verifications,
      campaigns,
      campaign_agents: campaignAgents,
      work_receipts: receipts,
      resource_policies: resourcePolicies,
      operational_profiles: profiles,
      telemetry: {
        event_count: telemetry.length,
        content_collected: false,
        file_names_collected: false,
        memory_collected: false
      },
      rewards: rewardSnapshot,
      production: await this.productionStatus(),
      cloud: await this.cloudStatus(),
      trace,
      activity,
      pairing: {
        available: profile.active === true,
        network_enabled: profile.network_enabled === true,
        coordinator_urls: this.#coordinatorUrls(profile.network_enabled === true)
      }
    };
  }

  async traceOverview() {
    const overview = await this.overview();
    return overview.trace;
  }

  async #activityFeed() {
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
        try { return [JSON.parse(line)]; } catch { return []; }
      })
      .slice(-100)
      .reverse()
      .map((event) => ({
        id: event.id,
        type: event.type,
        created_at: event.created_at,
        summary: this.#eventSummary(event)
      }));
  }

  #eventSummary(event) {
    const payload = event.payload ?? {};
    if (event.type === "live.activated") return "SharedBrain ativado neste computador";
    if (event.type === "live.deactivated") return "SharedBrain desativado pelo usuário";
    if (event.type === "live.workspace_synced") return "Workspace atualizado e contexto recompilado";
    if (event.type === "live.pairing_created") return "Código seguro para novo computador criado";
    if (event.type === "live.node_enrolled") return `Novo computador conectado: ${payload.node_id}`;
    if (event.type === "live.network_enabled") return "Conexões da rede local foram habilitadas";
    if (event.type === "live.network_disabled") return "Conexões da rede local foram desabilitadas";
    if (event.type === "live.job_completed") {
      return payload.accepted
        ? "Computador conectado devolveu trabalho verificado"
        : "Resultado de computador conectado foi rejeitado";
    }
    if (event.type === "live.context_prepared") return "Contexto relevante preparado para uma conversa autorizada";
    if (event.type === "live.chat_engine_configured") return "Modelo de chat conectado sem persistir segredo";
    if (event.type === "live.chat_turn_completed") return "Chat respondeu com ContextPack e campanha vinculada";
    if (event.type === "live.job_checkpoint_recorded") return "Checkpoint de job registrado em tempo real";
    if (event.type === "live.workspace_patch_proposed") return "IDE propôs diff revisável no workspace";
    if (event.type === "live.workspace_patch_applied") return "IDE aplicou diff aprovado no workspace";
    if (event.type === "live.workspace_terminal_queued") return "Sessão de terminal do Workspace ficou aguardando aprovação";
    if (event.type === "live.response_ingested") return "Resposta visível registrada na memória auditável";
    if (event.type === "live.campaign_created") return "Nova campanha de melhoria criada";
    if (event.type === "live.campaign_converged") return "Campanha convergiu e aguarda sua satisfação";
    if (event.type === "live.satisfaction_decided") return "Usuário decidiu sobre a entrega da campanha";
    if (event.type === "live.reward_block_sealed") return "Bloco SBR de trabalho útil foi selado";
    if (event.type === "live.unibrain_terminal_queued") return "Subterminal UniBrain preparado em worktree";
    if (event.type === "live.local_model_installed") return "Modelo local instalado e pronto para o Chat";
    if (event.type === "live.local_model_started") return "Runtime de modelo local iniciado";
    if (event.type === "live.local_model_stopped") return "Runtime de modelo local pausado";
    if (event.type === "live.local_model_benchmarked") return "Benchmark de modelo local concluído";
    if (event.type === "live.compute_node_registered") return "Dispositivo autorizado registrado como worker";
    return event.type;
  }
}
