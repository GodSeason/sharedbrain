import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

const IGNORED_SEGMENTS = new Set([
  ".git",
  ".obsidian",
  ".voicetree",
  ".sharedbrain",
  "runs",
  "node_modules",
  "system"
]);

function ignored(filePath) {
  return filePath
    .split(/[\\/]+/)
    .some((segment) => IGNORED_SEGMENTS.has(segment));
}

export class VaultWatcher {
  constructor(config, workflowService, gitScheduler) {
    this.config = config;
    this.workflowService = workflowService;
    this.gitScheduler = gitScheduler;
    this.timers = new Map();
    this.known = new Map();
  }

  async scanOnce() {
    for (const projectId of this.config.automationPilotProjects) {
      const root = path.join(this.config.projectsPath, projectId, "tasks");
      let entries = [];
      try {
        entries = await fsp.readdir(root, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
        await this.#process(path.join(root, entry.name));
      }
    }
  }

  async #process(filePath) {
    if (ignored(filePath)) return;
    let stat;
    try {
      stat = await fsp.stat(filePath);
    } catch {
      return;
    }
    const fingerprint = `${stat.size}:${stat.mtimeMs}`;
    if (this.known.get(filePath) === fingerprint) return;
    this.known.set(filePath, fingerprint);
    this.gitScheduler.schedule(
      path.relative(this.config.projectsPath, filePath).split(path.sep)[0]
    );
    await this.workflowService.triggerTask(filePath);
  }

  #debounce(filePath) {
    if (!filePath || ignored(filePath) || !filePath.endsWith(".md")) return;
    clearTimeout(this.timers.get(filePath));
    this.timers.set(
      filePath,
      setTimeout(() => {
        this.timers.delete(filePath);
        this.#process(filePath).catch((error) =>
          console.error("Watcher error:", error.message)
        );
      }, this.config.watcherDebounceMs)
    );
  }

  async start() {
    await this.scanOnce();
    try {
      this.watcher = fs.watch(
        this.config.projectsPath,
        { recursive: true },
        (_event, filename) => {
          if (!filename) return;
          this.#debounce(
            path.join(this.config.projectsPath, String(filename))
          );
        }
      );
    } catch {
      this.poller = setInterval(
        () => this.scanOnce().catch(() => {}),
        this.config.watcherDebounceMs
      );
    }
  }

  stop() {
    this.watcher?.close();
    clearInterval(this.poller);
    for (const timer of this.timers.values()) clearTimeout(timer);
  }
}
