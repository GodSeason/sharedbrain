export class GitScheduler {
  constructor(queue, config) {
    this.queue = queue;
    this.config = config;
    this.timer = null;
    this.pendingProjects = new Set();
  }

  schedule(projectId = "sharedbrain") {
    this.pendingProjects.add(projectId);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const projects = [...this.pendingProjects].sort();
      this.pendingProjects.clear();
      const bucket = Math.floor(
        Date.now() / Math.max(this.config.gitSyncDebounceMs, 1000)
      );
      this.queue
        .enqueue({
          project_id: "sharedbrain",
          type: "git.sync",
          payload: { projects },
          idempotency_key: `git-sync:${bucket}`
        })
        .catch(() => {});
    }, this.config.gitSyncDebounceMs);
  }

  stop() {
    clearTimeout(this.timer);
  }
}
