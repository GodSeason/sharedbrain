import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const detectedRoot = path.resolve(moduleDir, "..", "..", "..");

function loadLocalEnvironment(root) {
  const filePath = path.join(root, ".env.local");
  let content;
  try {
    content = fs.readFileSync(filePath, "utf8");
  } catch {
    return;
  }
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match || process.env[match[1]] !== undefined) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] = value;
  }
}

export function loadConfig(overrides = {}) {
  const root = path.resolve(
    overrides.root ?? process.env.SHAREDBRAIN_ROOT ?? detectedRoot
  );
  loadLocalEnvironment(root);

  return Object.freeze({
    root,
    host: overrides.host ?? process.env.SHAREDBRAIN_HOST ?? "127.0.0.1",
    port: Number(overrides.port ?? process.env.SHAREDBRAIN_PORT ?? 8787),
    storageDriver:
      overrides.storageDriver ??
      process.env.SHAREDBRAIN_STORAGE_DRIVER ??
      "file",
    localAdmin:
      overrides.localAdmin ??
      process.env.SHAREDBRAIN_LOCAL_ADMIN ??
      "local-admin",
    statePath: path.join(root, ".sharedbrain", "state.json"),
    eventsPath: path.join(root, ".sharedbrain", "events.jsonl"),
    deadLetterPath: path.join(root, ".sharedbrain", "dead-letter.jsonl"),
    credentialsPath: path.join(root, ".sharedbrain", "credentials"),
    generatedPath: path.join(root, "system", "generated"),
    projectsPath: path.join(root, "projects"),
    sharedPath: path.join(root, "shared"),
    claudeProjectsPath:
      overrides.claudeProjectsPath ??
      process.env.SHAREDBRAIN_CLAUDE_PROJECTS_PATH ??
      "D:\\Claude Projects",
    capturePollMs: Number(
      overrides.capturePollMs ??
        process.env.SHAREDBRAIN_CAPTURE_POLL_MS ??
        5000
    ),
    captureBackfillOnStart:
      String(
        overrides.captureBackfillOnStart ??
          process.env.SHAREDBRAIN_CAPTURE_BACKFILL_ON_START ??
          "true"
      ).toLowerCase() !== "false",
    captureClassificationReserveUsd: Number(
      overrides.captureClassificationReserveUsd ??
        process.env.SHAREDBRAIN_CAPTURE_CLASSIFICATION_RESERVE_USD ??
        0.05
    ),
    defaultModel:
      overrides.defaultModel ??
      process.env.SHAREDBRAIN_DEFAULT_MODEL ??
      "gpt-5.4",
    codexCommand:
      overrides.codexCommand ||
      process.env.SHAREDBRAIN_CODEX_COMMAND ||
      (process.platform === "win32" ? "cmd.exe" : "codex"),
    codexCommandPrefix:
      overrides.codexCommandPrefix ??
      (process.env.SHAREDBRAIN_CODEX_COMMAND_PREFIX
        ? process.env.SHAREDBRAIN_CODEX_COMMAND_PREFIX.split("|").filter(Boolean)
        : process.platform === "win32"
          ? ["/d", "/s", "/c", "codex.cmd"]
          : []),
    gitSyncDebounceMs: Number(
      overrides.gitSyncDebounceMs ??
        process.env.SHAREDBRAIN_GIT_SYNC_DEBOUNCE_MS ??
        5000
    ),
    watcherDebounceMs: Number(
      overrides.watcherDebounceMs ??
        process.env.SHAREDBRAIN_WATCHER_DEBOUNCE_MS ??
        2000
    ),
    workflowGlobalConcurrency: Number(
      process.env.SHAREDBRAIN_WORKFLOW_GLOBAL_CONCURRENCY ?? 4
    ),
    workflowProjectConcurrency: Number(
      process.env.SHAREDBRAIN_WORKFLOW_PROJECT_CONCURRENCY ?? 2
    ),
    globalBudgetPerDayUsd: Number(
      process.env.SHAREDBRAIN_GLOBAL_BUDGET_PER_DAY_USD ?? 50
    ),
    defaultAutomationRunBudgetUsd: Number(
      process.env.SHAREDBRAIN_AUTOMATION_RUN_BUDGET_USD ?? 5
    ),
    graphMaxAgents: Number(
      process.env.SHAREDBRAIN_GRAPH_MAX_AGENTS ?? 12
    ),
    graphMaxDepth: Number(
      process.env.SHAREDBRAIN_GRAPH_MAX_DEPTH ?? 5
    ),
    graphMaxRefinementRounds: Number(
      process.env.SHAREDBRAIN_GRAPH_MAX_REFINEMENT_ROUNDS ?? 5
    ),
    graphAgentPollMs: Number(
      process.env.SHAREDBRAIN_GRAPH_AGENT_POLL_MS ?? 3000
    ),
    graphAgentTimeoutMs: Number(
      process.env.SHAREDBRAIN_GRAPH_AGENT_TIMEOUT_MS ?? 45 * 60 * 1000
    ),
    graphBacklogBudgetRatio: Number(
      process.env.SHAREDBRAIN_GRAPH_BACKLOG_BUDGET_RATIO ?? 0.3
    ),
    voicetreeProjectPath:
      overrides.voicetreeProjectPath ??
      process.env.SHAREDBRAIN_VOICETREE_PROJECT_PATH ??
      root,
    voicetreeDaemonUrl:
      overrides.voicetreeDaemonUrl ??
      process.env.SHAREDBRAIN_VOICETREE_DAEMON_URL ??
      "",
    automationPilotProjects: new Set(
      String(
        process.env.SHAREDBRAIN_AUTOMATION_PROJECTS ??
          "sharedbrain,voicetree"
      )
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean)
    ),
    supabaseUrl: process.env.SUPABASE_URL ?? "",
    supabasePublishableKey: process.env.SUPABASE_PUBLISHABLE_KEY ?? "",
    supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
    systemAdminUserIds: new Set(
      String(process.env.SHAREDBRAIN_SYSTEM_ADMIN_USER_IDS ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean)
    ),
    liteLlmBaseUrl:
      process.env.LITELLM_BASE_URL ?? "http://127.0.0.1:4000/v1",
    liteLlmApiKey: process.env.LITELLM_API_KEY ?? ""
  });
}
