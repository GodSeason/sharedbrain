import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const home = process.env.USERPROFILE ?? process.env.HOME;
if (!home) throw new Error("Unable to locate the user profile");

async function readJson(filePath, fallback) {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

async function installClaudeHooks() {
  const settingsPath = path.join(home, ".claude", "settings.json");
  const settings = await readJson(settingsPath, {});
  settings.hooks ??= {};
  const events = ["SessionStart", "UserPromptSubmit", "Stop", "SessionEnd"];
  for (const event of events) {
    settings.hooks[event] ??= [];
    const groups = settings.hooks[event];
    const alreadyInstalled = groups.some((group) =>
      group.hooks?.some(
        (hook) =>
          hook.type === "http" &&
          hook.url === "http://127.0.0.1:8787/api/capture/hints"
      )
    );
    if (!alreadyInstalled) {
      groups.push({
        hooks: [
          {
            type: "http",
            url: "http://127.0.0.1:8787/api/capture/hints",
            timeout: 2
          }
        ]
      });
    }
  }
  await fs.mkdir(path.dirname(settingsPath), { recursive: true });
  await fs.writeFile(settingsPath, `${JSON.stringify(settings, null, 2)}\n`, "utf8");
  return settingsPath;
}

async function installOpenCodePlugin() {
  const source = path.join(
    root,
    "integrations",
    "opencode",
    "sharedbrain-capture.js"
  );
  const target = path.join(
    home,
    ".config",
    "opencode",
    "plugins",
    "sharedbrain-capture.js"
  );
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.copyFile(source, target);
  return target;
}

const claude = await installClaudeHooks();
const opencode = await installOpenCodePlugin();
console.log(JSON.stringify({ claude, opencode }, null, 2));
