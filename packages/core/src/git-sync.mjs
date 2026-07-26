import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { containsConcreteSecret } from "./redact.mjs";

function run(command, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve({ stdout: stdout.trim(), stderr: stderr.trim() })
        : reject(
            Object.assign(
              new Error(`${command} ${args.join(" ")} failed: ${stderr}`),
              { code }
            )
          )
    );
  });
}

export class GitSync {
  constructor(root) {
    this.root = root;
    this.commitChain = Promise.resolve();
  }

  async ensureRepository() {
    try {
      await run("git", ["rev-parse", "--show-toplevel"], this.root);
    } catch {
      await run("git", ["init", "-b", "main"], this.root);
    }
  }

  async status() {
    await this.ensureRepository();
    return (await run("git", ["status", "--short"], this.root)).stdout;
  }

  async assertNoSecrets() {
    await this.ensureRepository();
    const output = await run(
      "git",
      ["ls-files", "--modified", "--others", "--exclude-standard", "-z"],
      this.root
    );
    const files = output.stdout.split("\0").filter(Boolean);
    const violations = [];
    for (const relative of files) {
      const absolute = path.resolve(this.root, relative);
      if (!absolute.startsWith(path.resolve(this.root))) continue;
      let stat;
      try {
        stat = await fs.stat(absolute);
      } catch {
        continue;
      }
      if (!stat.isFile() || stat.size > 2 * 1024 * 1024) continue;
      const content = await fs.readFile(absolute, "utf8");
      if (content.includes("\0")) continue;
      if (containsConcreteSecret(content)) violations.push(relative);
    }
    if (violations.length) {
      throw new Error(
        `Commit blocked: likely secret in ${violations.join(", ")}`
      );
    }
  }

  async #commitPending(message) {
    await this.ensureRepository();
    const status = await this.status();
    if (!status) return { committed: false, pushed: false };
    await this.assertNoSecrets();
    await run("git", ["add", "--all"], this.root);
    await run(
      "git",
      [
        "-c",
        "user.name=SharedBrain Bot",
        "-c",
        "user.email=sharedbrain@local",
        "commit",
        "-m",
        message
      ],
      this.root
    );
    let pushed = false;
    try {
      const remotes = (await run("git", ["remote"], this.root)).stdout;
      if (remotes.split(/\r?\n/).includes("origin")) {
        await run("git", ["push", "origin", "HEAD"], this.root);
        pushed = true;
      }
    } catch {
      pushed = false;
    }
    return { committed: true, pushed };
  }

  async commitPending(message = "chore(brain): archive agent activity") {
    const operation = this.commitChain.then(() => this.#commitPending(message));
    this.commitChain = operation.catch(() => {});
    return operation;
  }
}
