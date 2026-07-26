import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const detectedRoot = path.resolve(moduleDir, "..", "..", "..");

function findCodexExecutable() {
  if (process.platform !== "win32") return "codex";
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) return "";
  const binRoot = path.join(localAppData, "OpenAI", "Codex", "bin");
  let candidates = [];
  try {
    candidates = fs
      .readdirSync(binRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(binRoot, entry.name, "codex.exe"))
      .filter((candidate) => fs.existsSync(candidate))
      .map((candidate) => ({
        path: candidate,
        mtimeMs: fs.statSync(candidate).mtimeMs
      }))
      .sort((a, b) => b.mtimeMs - a.mtimeMs || b.path.localeCompare(a.path));
  } catch {
    return "";
  }
  return candidates[0]?.path ?? "";
}

function inside(parent, child) {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

export function loadLiveConfig(overrides = {}) {
  const root = path.resolve(overrides.root ?? detectedRoot);
  const liveRoot = path.resolve(
    overrides.liveRoot ??
      process.env.SHAREDBRAIN_LIVE_ROOT ??
      path.join(root, ".sharedbrain-live")
  );
  if (liveRoot === root || !inside(root, liveRoot)) {
    throw new Error("Live state must use a dedicated directory inside the runtime");
  }

  const workspaceRoot = path.resolve(
    overrides.workspaceRoot ??
      process.env.SHAREDBRAIN_LIVE_WORKSPACE_ROOT ??
      root
  );
  if (!fs.existsSync(workspaceRoot)) {
    throw new Error(`Authorized workspace does not exist: ${workspaceRoot}`);
  }

  return Object.freeze({
    profile: "live",
    syntheticOnly: false,
    root,
    liveRoot,
    workspaceRoot,
    host: overrides.host ?? process.env.SHAREDBRAIN_LIVE_HOST ?? "127.0.0.1",
    cloudCoreUrl:
      overrides.cloudCoreUrl ??
      process.env.SHAREDBRAIN_CLOUD_CORE_URL ??
      "supabase://sharedbrain-control-plane",
    port: Number(overrides.port ?? process.env.SHAREDBRAIN_LIVE_PORT ?? 8791),
    networkPort: Number(
      overrides.networkPort ?? process.env.SHAREDBRAIN_LIVE_NETWORK_PORT ?? 8792
    ),
    statePath: path.join(liveRoot, "state.json"),
    eventsPath: path.join(liveRoot, "events.jsonl"),
    credentialsPath: path.join(liveRoot, "credentials"),
    artifactsPath: path.join(liveRoot, "artifacts"),
    projectsPath: path.join(liveRoot, "memory", "projects"),
    sharedPath: path.join(liveRoot, "memory", "shared"),
    worktreesPath: path.join(liveRoot, "worktrees"),
    telemetryPath: path.join(liveRoot, "telemetry"),
    localAdmin:
      overrides.localAdmin ??
      process.env.SHAREDBRAIN_LOCAL_ADMIN ??
      "local-admin",
    defaultProjectId: "sharedbrain",
    chatProvider:
      overrides.chatProvider ??
      process.env.SHAREDBRAIN_CHAT_PROVIDER ??
      "none",
    defaultModel:
      overrides.defaultModel ??
      process.env.SHAREDBRAIN_CHAT_MODEL ??
      process.env.SHAREDBRAIN_DEFAULT_MODEL ??
      "",
    chatBaseUrl:
      overrides.chatBaseUrl ??
      process.env.SHAREDBRAIN_CHAT_BASE_URL ??
      "",
    chatApiKeyEnv:
      overrides.chatApiKeyEnv ??
      process.env.SHAREDBRAIN_CHAT_API_KEY_ENV ??
      "OPENAI_API_KEY",
    codexCommand:
      overrides.codexCommand ??
      process.env.SHAREDBRAIN_CODEX_COMMAND ??
      findCodexExecutable(),
    codexCommandPrefix:
      overrides.codexCommandPrefix ??
      (process.env.SHAREDBRAIN_CODEX_COMMAND_PREFIX
        ? process.env.SHAREDBRAIN_CODEX_COMMAND_PREFIX.split("|").filter(Boolean)
        : []),
    chatTurnTimeoutMs: Number(
      overrides.chatTurnTimeoutMs ??
        process.env.SHAREDBRAIN_CHAT_TURN_TIMEOUT_MS ??
        5 * 60 * 1000
    ),
    consentVersion: "2026-06-24",
    maxFiles: Number(overrides.maxFiles ?? 2500),
    maxFileBytes: Number(overrides.maxFileBytes ?? 512 * 1024),
    maxTextBytes: Number(overrides.maxTextBytes ?? 24 * 1024 * 1024),
    pairingTtlMs: Number(overrides.pairingTtlMs ?? 10 * 60 * 1000),
    defaultCampaignBudgetPoints: Number(
      overrides.defaultCampaignBudgetPoints ?? 500
    ),
    defaultCampaignMaxIterations: Number(
      overrides.defaultCampaignMaxIterations ?? 3
    ),
    defaultCampaignDeadlineMs: Number(
      overrides.defaultCampaignDeadlineMs ?? 24 * 60 * 60 * 1000
    ),
    contextInitialUnits: Number(overrides.contextInitialUnits ?? 6),
    contextMaxExpansionRounds: Number(
      overrides.contextMaxExpansionRounds ?? 64
    )
  });
}

export function assertAuthorizedWorkspace(config, candidate) {
  const absolute = path.resolve(candidate);
  if (absolute !== config.workspaceRoot) {
    throw new Error("Workspace is not part of the explicit activation scope");
  }
  return absolute;
}
