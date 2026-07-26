import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";
import { DatabaseSync } from "node:sqlite";

function homePath(...segments) {
  return path.join(
    process.env.USERPROFILE ?? process.env.HOME ?? "",
    ...segments
  );
}

function asIso(value) {
  if (!value) return null;
  const numeric = Number(value);
  const date = Number.isFinite(numeric)
    ? new Date(numeric < 10_000_000_000 ? numeric * 1000 : numeric)
    : new Date(value);
  return Number.isNaN(date.valueOf()) ? null : date.toISOString();
}

function json(value, fallback = {}) {
  try {
    return typeof value === "string" ? JSON.parse(value) : value ?? fallback;
  } catch {
    return fallback;
  }
}

async function jsonLines(filePath) {
  const rows = [];
  const input = fs.createReadStream(filePath, { encoding: "utf8" });
  for await (const line of readline.createInterface({ input })) {
    try {
      rows.push(JSON.parse(line));
    } catch {}
  }
  return rows;
}

async function walk(root, predicate) {
  const results = [];
  async function visit(directory) {
    let entries;
    try {
      entries = await fsp.readdir(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) await visit(full);
      else if (predicate(full, entry)) results.push(full);
    }
  }
  await visit(root);
  return results;
}

function visibleText(parts) {
  if (typeof parts === "string") return parts;
  if (!Array.isArray(parts)) return "";
  return parts
    .filter((part) =>
      ["text", "input_text", "output_text"].includes(part?.type)
    )
    .map((part) => part.text ?? part.content ?? "")
    .filter(Boolean)
    .join("\n\n");
}

function toolSummary(parts) {
  if (!Array.isArray(parts)) return "";
  const tools = parts
    .filter((part) => part?.type === "tool_use" || part?.type === "tool")
    .map((part) => part.name ?? part.tool ?? part.state?.title)
    .filter(Boolean);
  return tools.length ? `Tools: ${[...new Set(tools)].join(", ")}` : "";
}

function withTimeout(promise, timeoutMs, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(
        () => reject(new Error(`${label} timed out after ${timeoutMs}ms`)),
        timeoutMs
      )
    )
  ]);
}

export class CaptureAdapter {
  constructor(options = {}) {
    this.options = options;
  }

  async discover() {
    return [];
  }

  async backfill() {
    return this.discover({ historical: true, since: 0 });
  }

  subscribe() {
    return () => {};
  }

  normalizeTurn(turn) {
    return turn;
  }

  async health() {
    return { ok: true };
  }
}

function normalizeCodexAppServerThread(thread) {
  const turns = [];
  for (const turn of thread.turns ?? []) {
    for (const item of turn.items ?? turn.messages ?? []) {
      const type = String(item.type ?? "").toLowerCase();
      const role = type.includes("user")
        ? "user"
        : type.includes("agent") || type.includes("assistant")
          ? "assistant"
          : null;
      if (!role) continue;
      const content =
        visibleText(item.content ?? item.parts) ||
        item.text ||
        item.message ||
        "";
      if (!String(content).trim()) continue;
      turns.push({
        id: item.id ?? `${turn.id ?? "turn"}:${turns.length}`,
        parent_id: item.parentId ?? null,
        role,
        content,
        created_at: asIso(item.createdAt ?? turn.createdAt),
        model: item.model ?? turn.model,
        final: true
      });
    }
  }
  return {
    source: "codex",
    source_name: "Codex Desktop",
    session: {
      id: thread.id,
      parent_id: thread.parentThreadId ?? null,
      title: thread.name ?? thread.title ?? "",
      cwd: thread.cwd ?? "",
      model: thread.model ?? "",
      status: thread.status?.type === "active" ? "active" : "completed",
      updated_at: asIso(thread.updatedAt ?? thread.updated_at),
      metadata: {
        source: thread.source ?? thread.originator ?? "codex-app-server"
      }
    },
    turns
  };
}

export class CodexCaptureAdapter extends CaptureAdapter {
  constructor(options = {}) {
    super(options);
    this.source = "codex";
    this.dbPath = options.dbPath ?? homePath(".codex", "state_5.sqlite");
    this.createCodex = options.createCodex;
    this.client = null;
  }

  async #fromAppServer(since) {
    if (!this.createCodex) return [];
    this.client ??= this.createCodex({ cwd: this.options.cwd });
    await withTimeout(this.client.start(), 10000, "Codex app-server startup");
    const batches = [];
    let cursor;
    do {
      const result = await withTimeout(
        this.client.request("thread/list", {
          limit: 100,
          ...(cursor ? { cursor } : {}),
          sortKey: "updated_at"
        }),
        10000,
        "Codex thread/list"
      );
      const threads = result.data ?? result.threads ?? [];
      for (const summary of threads) {
        const updated = Date.parse(
          asIso(summary.updatedAt ?? summary.updated_at) ?? 0
        );
        if (since && updated && updated < since) continue;
        const resultThread = await withTimeout(
          this.client.request("thread/read", {
            threadId: summary.id,
            includeTurns: true
          }),
          10000,
          `Codex thread/read ${summary.id}`
        );
        const thread = resultThread.thread ?? resultThread;
        const batch = normalizeCodexAppServerThread(thread);
        if (batch.turns.length) batches.push(batch);
      }
      cursor = result.nextCursor ?? result.next_cursor ?? null;
    } while (cursor);
    return batches;
  }

  async #fromRollouts(since) {
    if (!fs.existsSync(this.dbPath)) return [];
    const db = new DatabaseSync(this.dbPath, { readOnly: true });
    let threads;
    try {
      threads = db
        .prepare(
          "select id, rollout_path, cwd, title, source, model, created_at, updated_at, archived from threads order by updated_at asc"
        )
        .all();
    } finally {
      db.close();
    }
    const batches = [];
    for (const thread of threads) {
      const updatedAt = Number(thread.updated_at ?? 0) * 1000;
      if (since && updatedAt && updatedAt < since) continue;
      const rolloutPath = String(thread.rollout_path ?? "").replace(/^\\\\\?\\/, "");
      if (!rolloutPath || !fs.existsSync(rolloutPath)) continue;
      const rows = await jsonLines(rolloutPath);
      const meta = rows.find((row) => row.type === "session_meta")?.payload ?? {};
      const turns = [];
      for (const row of rows) {
        if (row.type !== "event_msg") continue;
        const payload = row.payload ?? {};
        const role =
          payload.type === "user_message"
            ? "user"
            : payload.type === "agent_message"
              ? "assistant"
              : null;
        if (!role || !String(payload.message ?? "").trim()) continue;
        turns.push({
          id: `${row.timestamp}:${payload.type}:${turns.length}`,
          role,
          content: payload.message,
          created_at: row.timestamp,
          model: thread.model,
          final: true
        });
      }
      batches.push({
        source: "codex",
        source_name: "Codex Desktop",
        session: {
          id: thread.id,
          title: thread.title ?? "",
          cwd: meta.cwd ?? thread.cwd ?? "",
          model: thread.model ?? "",
          source_path: rolloutPath,
          status: "active",
          updated_at: asIso(thread.updated_at),
          metadata: {
            source: thread.source,
            archived: Boolean(thread.archived),
            fallback: "rollout-jsonl"
          }
        },
        turns
      });
    }
    return batches;
  }

  async discover({ since = 0 } = {}) {
    try {
      const official = await this.#fromAppServer(since);
      if (official.length) return official;
    } catch (error) {
      this.lastAppServerError = error.message;
      await this.client?.stop().catch(() => {});
      this.client = null;
    }
    return this.#fromRollouts(since);
  }

  async health() {
    return {
      ok: fs.existsSync(this.dbPath),
      app_server_error: this.lastAppServerError ?? null,
      fallback: this.dbPath
    };
  }

  async close() {
    await this.client?.stop().catch(() => {});
  }
}

function claudeTurns(rows) {
  const turns = [];
  const pendingTools = [];
  for (const row of rows) {
    if (!["user", "assistant"].includes(row.type)) continue;
    const content = row.message?.content;
    const text = visibleText(content);
    const execution = toolSummary(content);
    if (row.type === "user") {
      if (!text || (Array.isArray(content) && content.every((part) => part.type === "tool_result"))) {
        continue;
      }
    }
    if (row.type === "assistant" && execution && !text) {
      pendingTools.push(execution);
      continue;
    }
    if (row.type === "assistant" && !text) continue;
    const executionSummary =
      row.type === "assistant"
        ? [...pendingTools.splice(0), execution].filter(Boolean).join("\n")
        : "";
    turns.push({
      id: row.uuid ?? row.message?.id ?? `${row.timestamp}:${turns.length}`,
      parent_id: row.parentUuid ?? null,
      role: row.type,
      content: text,
      execution_summary: executionSummary,
      created_at: row.timestamp,
      cwd: row.cwd,
      model: row.message?.model,
      agent: row.agent_type ?? "claude",
      source_path: row.transcript_path,
      final: true,
      usage: row.message?.usage
        ? {
            input_tokens: Number(row.message.usage.input_tokens ?? 0),
            output_tokens: Number(row.message.usage.output_tokens ?? 0)
          }
        : {}
    });
  }
  return turns;
}

export class ClaudeCaptureAdapter extends CaptureAdapter {
  constructor(options = {}) {
    super(options);
    this.source = "claude-code";
    this.root = options.root ?? homePath(".claude", "projects");
  }

  async discover({ since = 0 } = {}) {
    const files = await walk(
      this.root,
      (full) => full.toLowerCase().endsWith(".jsonl")
    );
    const batches = [];
    for (const filePath of files) {
      const stat = await fsp.stat(filePath);
      if (since && stat.mtimeMs < since) continue;
      const rows = await jsonLines(filePath);
      if (!rows.length) continue;
      const turns = claudeTurns(rows);
      if (!turns.length) continue;
      const sessionId =
        rows.find((row) => row.sessionId)?.sessionId ??
        path.basename(filePath, ".jsonl");
      const title =
        [...rows].reverse().find((row) => row.type === "ai-title")?.aiTitle ??
        turns.find((turn) => turn.role === "user")?.content ??
        "";
      const groups = new Map();
      for (const turn of turns) {
        const cwd =
          turn.cwd ??
          rows.find((row) => row.cwd)?.cwd ??
          this.options.defaultCwd ??
          "";
        if (!groups.has(cwd)) groups.set(cwd, []);
        groups.get(cwd).push(turn);
      }
      for (const [cwd, group] of groups) {
        batches.push({
          source: "claude-code",
          source_name: "Claude Code",
          session: {
            id: sessionId,
            parent_id:
              rows.find((row) => row.parentSessionId)?.parentSessionId ?? null,
            title: String(title).slice(0, 500),
            cwd,
            model: group.find((turn) => turn.model)?.model ?? "",
            agent: "claude",
            source_path: filePath,
            status: "active",
            updated_at: stat.mtime.toISOString(),
            metadata: {
              sidechain: rows.some((row) => row.isSidechain === true)
            }
          },
          turns: group
        });
      }
    }
    return batches;
  }

  async health() {
    return { ok: fs.existsSync(this.root), root: this.root };
  }
}

export class OpenCodeCaptureAdapter extends CaptureAdapter {
  constructor(options = {}) {
    super(options);
    this.source = "opencode";
    this.dbPath =
      options.dbPath ??
      homePath(".local", "share", "opencode", "opencode.db");
  }

  async discover({ since = 0 } = {}) {
    if (!fs.existsSync(this.dbPath)) return [];
    const db = new DatabaseSync(this.dbPath, { readOnly: true });
    try {
      const sessions = db
        .prepare("select * from session order by time_updated asc")
        .all()
        .filter((session) => !since || Number(session.time_updated) >= since);
      const messageQuery = db.prepare(
        "select * from message where session_id = ? order by time_created asc"
      );
      const partQuery = db.prepare(
        "select * from part where session_id = ? and message_id = ? order by time_created asc"
      );
      const batches = [];
      for (const session of sessions) {
        const turns = [];
        for (const message of messageQuery.all(session.id)) {
          const info = json(message.data);
          if (!["user", "assistant"].includes(info.role)) continue;
          if (
            info.role === "assistant" &&
            !info.time?.completed &&
            info.finish !== "stop"
          ) {
            continue;
          }
          const parts = partQuery
            .all(session.id, message.id)
            .map((row) => json(row.data));
          const text = parts
            .filter((part) => part.type === "text")
            .map((part) => part.text)
            .filter(Boolean)
            .join("\n\n");
          const tools = parts
            .filter((part) => part.type === "tool")
            .map(
              (part) =>
                `${part.tool ?? part.state?.title ?? "tool"}: ${
                  part.state?.status ?? "recorded"
                }`
            );
          const patches = parts.filter((part) => part.type === "patch").length;
          const execution = [
            ...tools,
            ...(patches ? [`Patches recorded: ${patches}`] : [])
          ].join("\n");
          if (!text && !execution) continue;
          turns.push({
            id: message.id,
            parent_id: info.parentID ?? null,
            role: info.role,
            content: text || "Tool activity completed.",
            execution_summary: execution,
            created_at: asIso(message.time_created),
            model: info.modelID ?? info.model?.modelID,
            agent: info.agent ?? session.agent ?? "opencode",
            usage: info.tokens
              ? {
                  input_tokens: Number(info.tokens.input ?? 0),
                  output_tokens: Number(info.tokens.output ?? 0),
                  cost_usd: Number(info.cost ?? 0)
                }
              : {},
            final: true
          });
        }
        if (!turns.length) continue;
        const model = json(session.model);
        batches.push({
          source: "opencode",
          source_name: "OpenCode",
          session: {
            id: session.id,
            parent_id: session.parent_id,
            title: session.title ?? session.slug ?? "",
            cwd: session.directory ?? "",
            model: model.id ?? "",
            agent: session.agent ?? "opencode",
            source_path: this.dbPath,
            status: session.time_archived ? "completed" : "active",
            updated_at: asIso(session.time_updated),
            metadata: {
              provider: model.providerID ?? "",
              slug: session.slug,
              version: session.version
            }
          },
          turns
        });
      }
      return batches;
    } finally {
      db.close();
    }
  }

  async health() {
    return { ok: fs.existsSync(this.dbPath), database: this.dbPath };
  }
}

export function createCaptureAdapters(services) {
  return [
    new CodexCaptureAdapter({
      cwd: services.config.root,
      createCodex: (options) => services.createCodex(options)
    }),
    new ClaudeCaptureAdapter(),
    new OpenCodeCaptureAdapter()
  ];
}
