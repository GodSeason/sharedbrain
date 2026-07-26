import path from "node:path";
import { fileURLToPath } from "node:url";

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const detectedRoot = path.resolve(moduleDir, "..", "..", "..");

function inside(parent, child) {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

export function loadSandboxConfig(overrides = {}) {
  const root = path.resolve(overrides.root ?? detectedRoot);
  const sandboxRoot = path.resolve(
    overrides.sandboxRoot ??
      process.env.SHAREDBRAIN_SANDBOX_ROOT ??
      path.join(root, ".sharedbrain-sandbox")
  );
  if (sandboxRoot === root || !inside(root, sandboxRoot)) {
    throw new Error("Sandbox root must be a dedicated directory inside the workspace");
  }

  const vaultPath = path.join(sandboxRoot, "vault");
  return Object.freeze({
    profile: "sandbox",
    syntheticOnly: true,
    networkEnabled: false,
    root,
    sandboxRoot,
    host: overrides.host ?? "127.0.0.1",
    port: Number(overrides.port ?? process.env.SHAREDBRAIN_SANDBOX_PORT ?? 8790),
    storageDriver: "file",
    localAdmin: "sandbox-admin",
    statePath: path.join(sandboxRoot, "state.json"),
    eventsPath: path.join(sandboxRoot, "events.jsonl"),
    deadLetterPath: path.join(sandboxRoot, "dead-letter.jsonl"),
    credentialsPath: path.join(sandboxRoot, "credentials"),
    generatedPath: path.join(sandboxRoot, "generated"),
    projectsPath: path.join(vaultPath, "projects"),
    sharedPath: path.join(vaultPath, "shared"),
    artifactsPath: path.join(sandboxRoot, "artifacts"),
    defaultProjectId: "sharedbrain-sandbox",
    defaultCampaignBudgetPoints: Number(
      overrides.defaultCampaignBudgetPoints ?? 500
    ),
    maxContextExpansionRounds: Number(
      overrides.maxContextExpansionRounds ?? 8
    )
  });
}

export function assertSandboxPath(config, candidate) {
  const absolute = path.resolve(candidate);
  if (!inside(config.sandboxRoot, absolute)) {
    throw new Error(`Path is outside the sandbox: ${absolute}`);
  }
  return absolute;
}
