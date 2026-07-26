import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

function run(command, args, cwd, timeoutMs = 10 * 60 * 1000) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true
    });
    let stdout = "";
    let stderr = "";
    const timeout = setTimeout(() => {
      child.kill();
      reject(new Error(`${command} timed out`));
    }, timeoutMs);
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timeout);
      if (code === 0) {
        resolve({ stdout: stdout.trim(), stderr: stderr.trim() });
      } else {
        reject(
          Object.assign(
            new Error(
              `${command} ${args.join(" ")} failed: ${stderr || stdout}`
            ),
            { code, stdout, stderr }
          )
        );
      }
    });
  });
}

const CRITICAL_PATHS = [
  /(^|\/)(supabase\/migrations|migrations)\//i,
  /(^|\/)(auth|permissions|iam|security|billing|payments|secrets?)\//i,
  /(^|\/)(\.github\/workflows|terraform|infra\/gcp|infra\/cloudflare)\//i,
  /(^|\/)(schema\.sql|rls\.sql)$/i
];

export function classifyCriticalFiles(files) {
  return files.filter((file) =>
    CRITICAL_PATHS.some((pattern) => pattern.test(file.replaceAll("\\", "/")))
  );
}

export class GitDelivery {
  constructor(config, store) {
    this.config = config;
    this.store = store;
  }

  async prepare(workflow, project) {
    const sourceRoot = project.working_directory;
    if (!sourceRoot) throw new Error("Project working_directory is missing");
    await run("git", ["rev-parse", "--show-toplevel"], sourceRoot);
    const branch = `codex/brain-${workflow.task_id}-${workflow.id.slice(-8)}`;
    const worktreeRoot = path.join(
      this.config.root,
      ".sharedbrain",
      "worktrees",
      workflow.id
    );
    await fs.mkdir(path.dirname(worktreeRoot), { recursive: true });
    await run(
      "git",
      ["worktree", "add", "-b", branch, worktreeRoot, "HEAD"],
      sourceRoot
    );
    return { sourceRoot, worktreeRoot, branch };
  }

  async changedFiles(worktreeRoot) {
    const output = await run(
      "git",
      ["status", "--short", "--untracked-files=all"],
      worktreeRoot
    );
    return output.stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => line.slice(3).trim());
  }

  async validate(workflow, delivery, policy) {
    const files = await this.changedFiles(delivery.worktreeRoot);
    if (!files.length) throw new Error("Agent produced no file changes");
    const criticalFiles = classifyCriticalFiles(files);
    if (criticalFiles.length) {
      const approval = await this.store.create(
        "approvals",
        {
          project_id: workflow.project_id,
          action: "security.change",
          requested_by: null,
          payload: {
            workflow_id: workflow.id,
            branch: delivery.branch,
            files: criticalFiles,
            requested_by: "workflow-runner"
          },
          status: "pending"
        },
        "apr"
      );
      return { files, criticalFiles, approval, checks: [] };
    }
    const checks = [];
    for (const command of policy.checks ?? []) {
      const started = Date.now();
      try {
        const result =
          process.platform === "win32"
            ? await run(
                "cmd.exe",
                ["/d", "/s", "/c", command],
                delivery.worktreeRoot,
                Number(policy.check_timeout_ms ?? 15 * 60 * 1000)
              )
            : await run(
                "sh",
                ["-lc", command],
                delivery.worktreeRoot,
                Number(policy.check_timeout_ms ?? 15 * 60 * 1000)
              );
        checks.push({
          command,
          ok: true,
          duration_ms: Date.now() - started,
          output: `${result.stdout}\n${result.stderr}`.trim().slice(-4000)
        });
      } catch (error) {
        checks.push({
          command,
          ok: false,
          duration_ms: Date.now() - started,
          output: String(error.message).slice(-4000)
        });
        return { files, criticalFiles: [], approval: null, checks };
      }
    }
    return { files, criticalFiles: [], approval: null, checks };
  }

  async publish(workflow, delivery, policy) {
    await run("git", ["add", "--all"], delivery.worktreeRoot);
    await run(
      "git",
      [
        "-c",
        "user.name=SharedBrain Bot",
        "-c",
        "user.email=sharedbrain@local",
        "commit",
        "-m",
        `feat(brain): ${workflow.title}`
      ],
      delivery.worktreeRoot
    );
    const remotes = (
      await run("git", ["remote"], delivery.worktreeRoot)
    ).stdout.split(/\r?\n/);
    if (!remotes.includes("origin")) {
      throw Object.assign(
        new Error("Branch committed locally; origin remote is not configured"),
        { delivery }
      );
    }
    await run(
      "git",
      ["push", "--set-upstream", "origin", delivery.branch],
      delivery.worktreeRoot
    );
    let ghVersion;
    try {
      ghVersion = await run("gh", ["--version"], delivery.worktreeRoot);
    } catch {
      throw Object.assign(
        new Error("Branch pushed; GitHub CLI is required to create and merge PR"),
        { delivery }
      );
    }
    const pr = await run(
      "gh",
      [
        "pr",
        "create",
        "--fill",
        "--head",
        delivery.branch,
        "--body",
        `Automated SharedBrain workflow ${workflow.id}`
      ],
      delivery.worktreeRoot
    );
    const pullRequestUrl = pr.stdout.split(/\r?\n/).find((line) =>
      line.startsWith("http")
    );
    if (policy.auto_merge !== false) {
      await run(
        "gh",
        ["pr", "merge", "--squash", "--auto", "--delete-branch"],
        delivery.worktreeRoot
      );
    }
    return {
      branch: delivery.branch,
      pull_request_url: pullRequestUrl,
      auto_merge_requested: policy.auto_merge !== false,
      gh: ghVersion.stdout.split(/\r?\n/)[0]
    };
  }

  async cleanup(delivery) {
    if (!delivery?.worktreeRoot) return;
    try {
      await run(
        "git",
        ["worktree", "remove", "--force", delivery.worktreeRoot],
        delivery.sourceRoot
      );
    } catch {}
  }
}
