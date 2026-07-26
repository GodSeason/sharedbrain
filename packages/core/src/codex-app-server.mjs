import { spawn } from "node:child_process";
import readline from "node:readline";

export class CodexAppServer {
  constructor(options = {}) {
    this.command = options.command ?? "codex";
    this.commandPrefix = options.commandPrefix ?? [];
    this.cwd = options.cwd;
    this.env = options.env ?? process.env;
    this.model = options.model;
    this.approvalPolicy = options.approvalPolicy ?? "never";
    this.sandbox = options.sandbox ?? "workspace-write";
    this.turnTimeoutMs = options.turnTimeoutMs ?? 30 * 60 * 1000;
    this.sequence = 0;
    this.pending = new Map();
    this.listeners = new Set();
  }

  async start() {
    if (this.child) return;
    this.child = spawn(
      this.command,
      [...this.commandPrefix, "app-server", "--listen", "stdio://"],
      {
      cwd: this.cwd,
      env: this.env,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true
      }
    );
    this.child.stderr.on("data", (chunk) => {
      for (const listener of this.listeners) {
        listener({ method: "codex/stderr", params: { text: String(chunk) } });
      }
    });
    this.child.on("error", (error) => {
      for (const [, pending] of this.pending) pending.reject(error);
      this.pending.clear();
    });
    this.child.on("exit", (code) => {
      for (const [, pending] of this.pending) {
        pending.reject(new Error(`Codex app-server exited with code ${code}`));
      }
      this.pending.clear();
    });
    const lines = readline.createInterface({ input: this.child.stdout });
    lines.on("line", (line) => this.#receive(line));
    await this.request("initialize", {
      clientInfo: {
        name: "sharedbrain",
        title: "SharedBrain",
        version: "0.1.0"
      }
    });
    this.notify("initialized", {});
  }

  #receive(line) {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    if (message.id !== undefined && this.pending.has(message.id)) {
      const pending = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
      return;
    }
    for (const listener of this.listeners) listener(message);
  }

  request(method, params) {
    if (!this.child?.stdin?.writable) {
      return Promise.reject(new Error("Codex app-server is not running"));
    }
    const id = ++this.sequence;
    const promise = new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
    });
    this.child.stdin.write(`${JSON.stringify({ method, id, params })}\n`);
    return promise;
  }

  notify(method, params) {
    this.child.stdin.write(`${JSON.stringify({ method, params })}\n`);
  }

  onEvent(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async runTurn({ prompt, cwd, model = this.model, threadId: existingThreadId }) {
    await this.start();
    let threadId = existingThreadId;
    if (threadId) {
      const resumed = await this.request("thread/resume", {
        threadId,
        ...(model ? { model } : {}),
        ...(cwd ? { cwd } : {}),
        approvalPolicy: this.approvalPolicy,
        sandbox: this.sandbox
      });
      threadId = resumed?.thread?.id ?? threadId;
    } else {
      const threadResult = await this.request("thread/start", {
        ...(model ? { model } : {}),
        ...(cwd ? { cwd } : {}),
        approvalPolicy: this.approvalPolicy,
        sandbox: this.sandbox
      });
      threadId = threadResult.thread.id;
    }
    const events = [];
    let completion;
    const completionPromise = new Promise((resolve, reject) => {
      completion = { resolve, reject };
    });
    let turnId;
    const unsubscribe = this.onEvent((event) => {
      events.push(event);
      const eventThreadId =
        event.params?.threadId ?? event.params?.turn?.threadId;
      const eventTurnId = event.params?.turnId ?? event.params?.turn?.id;
      const matchesTurn =
        eventThreadId === threadId ||
        (turnId && eventTurnId === turnId) ||
        (!eventThreadId && !eventTurnId);
      if (
        event.method === "turn/completed" &&
        matchesTurn
      ) {
        completion.resolve(event.params);
      }
      if (
        event.method === "turn/failed" &&
        matchesTurn
      ) {
        completion.reject(new Error(event.params?.error?.message ?? "Turn failed"));
      }
    });
    const started = await this.request("turn/start", {
      threadId,
      input: [{ type: "text", text: prompt }]
    });
    turnId = started?.turn?.id ?? started?.id;
    const timeout = setTimeout(
      () => completion.reject(new Error("Codex turn timed out")),
      this.turnTimeoutMs
    );
    const result = await completionPromise.finally(() => {
      clearTimeout(timeout);
      unsubscribe();
    });
    return { threadId, turnId, result, events };
  }

  async steerTurn({ threadId, turnId, prompt }) {
    await this.start();
    return this.request("turn/steer", {
      threadId,
      turnId,
      input: [{ type: "text", text: prompt }]
    });
  }

  async stop() {
    if (!this.child) return;
    this.child.kill();
    this.child = null;
  }
}
