import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { nowIso } from "./ids.mjs";
import { redactSecrets } from "./redact.mjs";
import { toFrontmatter } from "./yaml.mjs";

const SENSITIVE =
  /\b(auth|authentication|permission|secret|api key|token|password|payment|billing|delete|drop table|migration|security|producao|produção|pagamento|senha|segredo|permissao|permissão|excluir|deletar)\b/i;
const ACTIONABLE =
  /\b(faça|faca|implemente|corrija|execute|instale|crie|adicione|remova|atualize|analise|investigue|configure|deploy|build|fix|implement|create|add|remove|update|install|run|execute|analyze|investigate|configure)\b/i;

function hash(value, length = 32) {
  return createHash("sha256").update(String(value)).digest("hex").slice(0, length);
}

function deterministicId(prefix, value) {
  return `${prefix}_${hash(value)}`;
}

function slug(value) {
  return String(value)
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 64);
}

export function normalizeWorkspacePath(value) {
  let normalized = String(value ?? "").trim().replace(/^\\\\\?\\/, "");
  const wsl = normalized.match(/^\/mnt\/([a-z])\/(.*)$/i);
  if (wsl) normalized = `${wsl[1].toUpperCase()}:\\${wsl[2]}`;
  normalized = normalized.replaceAll("/", "\\").replace(/[\\]+$/, "");
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

function titleFor(content) {
  return String(content)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100) || "Tarefa capturada";
}

function parseClassification(content) {
  const match = String(content).match(/\{[\s\S]*\}/);
  if (!match) throw new Error("Classifier returned no JSON object");
  const parsed = JSON.parse(match[0]);
  return {
    actionable: parsed.actionable === true,
    confidence: Math.max(0, Math.min(1, Number(parsed.confidence ?? 0))),
    title: titleFor(parsed.title ?? ""),
    pipeline: ["research", "organize", "delivery"].includes(parsed.pipeline)
      ? parsed.pipeline
      : "delivery",
    objective: String(parsed.objective ?? parsed.title ?? "").slice(0, 2000),
    acceptance_criteria: Array.isArray(parsed.acceptance_criteria)
      ? parsed.acceptance_criteria.map(String).filter(Boolean).slice(0, 12)
      : [],
    reason: String(parsed.reason ?? "").slice(0, 500),
    sensitive: parsed.sensitive === true
  };
}

export class CaptureService {
  constructor(services) {
    this.services = services;
    this.config = services.config;
  }

  async updateSource(source, patch = {}) {
    const previous = await this.services.store.get("capture_sources", source);
    const row = await this.services.store.upsert(
      "capture_sources",
      (item) => item.id === source,
      {
        id: source,
        name: patch.name ?? source,
        kind: patch.kind ?? "local",
        enabled: patch.enabled !== false,
        status: patch.status ?? "online",
        last_seen_at: nowIso(),
        ...patch
      },
      "cap"
    );
    if (
      !previous ||
      previous.status !== row.status ||
      previous.error !== row.error
    ) {
      await this.services.events.publish("capture.source_health_changed", {
        project_id: "sharedbrain",
        source,
        status: row.status,
        error: row.error ?? null
      });
    }
    return row;
  }

  async ensureVoiceTreeVisibility(projectIds = null) {
    const databasePath = path.join(
      this.config.root,
      ".voicetree",
      "folder-visibility.db"
    );
    try {
      await fs.access(databasePath);
    } catch {
      return { configured: false, reason: "Graph visibility database not found" };
    }
    const projects =
      projectIds ??
      (await this.services.store.list("projects"))
        .filter((project) => project.id !== "shared")
        .map((project) => project.id);
    const root = this.config.root.replaceAll("\\", "/");
    const wslRoot = root.replace(
      /^([A-Za-z]):/,
      (_, drive) => `/mnt/${drive.toLowerCase()}`
    );
    const db = new DatabaseSync(databasePath);
    try {
      const view = db
        .prepare("select view_id from views where is_active = 1 limit 1")
        .get();
      if (!view) return { configured: false, reason: "No active graph view" };
      const statement = db.prepare(
        `insert into folder_visibility (view_id, path, state)
         values (?, ?, 'hidden')
         on conflict (view_id, path) do update set state = 'hidden'`
      );
      for (const projectId of projects) {
        statement.run(
          view.view_id,
          `${wslRoot}/projects/${projectId}/runs`
        );
      }
      return { configured: true, projects: projects.length };
    } finally {
      db.close();
    }
  }

  async resolveProject(cwd) {
    const normalized = normalizeWorkspacePath(cwd);
    const sharedBrainRoot = normalizeWorkspacePath(this.config.root);
    const projectsRoot = normalizeWorkspacePath(this.config.claudeProjectsPath);
    if (!normalized || normalized === projectsRoot || normalized === sharedBrainRoot) {
      return this.services.store.get("projects", "sharedbrain");
    }

    const projects = await this.services.store.list("projects");
    if (normalized.startsWith(`${projectsRoot}\\`)) {
      const relative = normalized.slice(projectsRoot.length + 1);
      const folder = relative.split("\\")[0];
      const folderRoot = `${projectsRoot}\\${folder}`;
      const registered = projects.find(
        (project) =>
          normalizeWorkspacePath(project.working_directory) === folderRoot
      );
      if (registered) return registered;
      if (folder && !folder.startsWith(".")) {
        return this.#createProject(
          folder,
          path.join(this.config.claudeProjectsPath, folder)
        );
      }
    }

    const matches = projects
      .filter((project) => project.id !== "shared")
      .map((project) => ({
        project,
        root: normalizeWorkspacePath(project.working_directory)
      }))
      .filter(
        ({ root }) =>
          root &&
          (normalized === root || normalized.startsWith(`${root}\\`))
      )
      .sort((a, b) => b.root.length - a.root.length);
    if (matches[0]) return matches[0].project;
    return this.services.store.get("projects", "sharedbrain");
  }

  async #createProject(folder, workingDirectory) {
    let projectId = slug(folder) || `project-${hash(folder, 8)}`;
    const existingById = await this.services.store.get("projects", projectId);
    if (existingById) return existingById;
    const contextDirectory = path.join(this.config.projectsPath, projectId);
    for (const directory of [
      "overview",
      "architecture",
      "decisions",
      "tasks",
      "knowledge",
      "incidents",
      "artifacts",
      "runs"
    ]) {
      await fs.mkdir(path.join(contextDirectory, directory), { recursive: true });
    }
    const project = await this.services.store.create(
      "projects",
      {
        id: projectId,
        name: folder,
        classification: "internal",
        status: "active",
        working_directory: workingDirectory,
        context_directory: contextDirectory,
        budget_per_run_usd: 1,
        budget_per_day_usd: 5,
        allowed_providers: ["deepseek", "litellm", "codex"],
        allowed_models: ["brain-fast", "brain-deep", "brain-code"],
        created_by_capture: true
      },
      "prj"
    );
    await this.services.store.upsert(
      "memberships",
      (row) =>
        row.user_id === this.config.localAdmin && row.project_id === projectId,
      {
        user_id: this.config.localAdmin,
        project_id: projectId,
        role: "owner"
      },
      "mem"
    );
    await this.services.store.upsert(
      "automation_policies",
      (row) => row.project_id === projectId,
      {
        project_id: projectId,
        enabled: true,
        allowed_pipelines: ["research", "organize", "delivery"],
        checks: [],
        auto_merge: true,
        auto_deploy: false,
        rollout: "capture-auto"
      },
      "aut"
    );
    this.config.automationPilotProjects.add(projectId);
    const projectYaml = [
      `id: ${projectId}`,
      `name: ${JSON.stringify(folder)}`,
      "classification: internal",
      "status: active",
      `code_repositories:`,
      `  - ${workingDirectory}`,
      "context_repository: local",
      "automation:",
      "  enabled: true",
      "  rollout: capture-auto",
      ""
    ].join("\n");
    await fs.writeFile(path.join(contextDirectory, "project.yaml"), projectYaml, {
      encoding: "utf8",
      flag: "wx"
    }).catch((error) => {
      if (error.code !== "EEXIST") throw error;
    });
    const catalogPath = path.join(
      this.config.projectsPath,
      "sharedbrain",
      "knowledge",
      `project-catalog-${projectId}.md`
    );
    await fs.mkdir(path.dirname(catalogPath), { recursive: true });
    await fs.writeFile(
      catalogPath,
      `${toFrontmatter({
        project_id: "sharedbrain",
        type: "project-catalog",
        linked_project_id: projectId,
        working_directory: workingDirectory,
        created_at: nowIso()
      })}# ${folder}\n\nProjeto criado automaticamente pela ponte de captura.\n\n- Contexto: [[../../${projectId}/overview/README]]\n- Codigo: \`${workingDirectory}\`\n`,
      { encoding: "utf8", flag: "wx" }
    ).catch((error) => {
      if (error.code !== "EEXIST") throw error;
    });
    await this.services.events.publish("capture.project_created", {
      project_id: projectId,
      working_directory: workingDirectory
    });
    await this.ensureVoiceTreeVisibility([projectId]);
    this.services.gitScheduler.schedule(projectId);
    return project;
  }

  async ingest(input, { historical = input.historical === true } = {}) {
    if (!input?.source || !input?.session?.id) {
      throw Object.assign(new Error("source and session.id are required"), {
        status: 400
      });
    }
    const source = String(input.source);
    const sessionInput = input.session;
    const assigned = (
      await this.services.store.list(
        "capture_sessions",
        (row) =>
          row.source === source &&
          row.external_session_id === String(sessionInput.id) &&
          row.assigned_project_id
      )
    )[0];
    const project = assigned
      ? await this.services.store.get("projects", assigned.assigned_project_id)
      : await this.resolveProject(sessionInput.cwd);
    if (!project) throw new Error("SharedBrain project is not bootstrapped");
    await this.updateSource(source, {
      name: input.source_name ?? source,
      status: "online",
      kind: input.source_kind ?? "local"
    });

    const sessionKey = `${source}:${sessionInput.id}:${project.id}`;
    const sessionId = deterministicId("cps", sessionKey);
    const parent = sessionInput.parent_id
      ? (
          await this.services.store.list(
            "capture_sessions",
            (row) =>
              row.source === source &&
              row.external_session_id === sessionInput.parent_id
          )
        )[0]
      : null;
    const runId = deterministicId("run", `capture:${sessionKey}`);
    let run = await this.services.store.get("runs", runId);
    if (!run) {
      run = await this.services.store.create(
        "runs",
        {
          id: runId,
          project_id: project.id,
          status: "capturing",
          agent: source,
          model: sessionInput.model ?? "unknown",
          author_id: this.config.localAdmin,
          prompt: redactSecrets(sessionInput.title ?? `Captured ${source} session`),
          classification: "internal",
          capture_source: source,
          external_session_id: String(sessionInput.id),
          parent_external_session_id: sessionInput.parent_id ?? null,
          parent_run_id: parent?.run_id ?? null,
          source_path: sessionInput.source_path ?? null,
          working_directory: sessionInput.cwd ?? null,
          historical
        },
        "run"
      );
    }
    const captureSession = await this.services.store.upsert(
      "capture_sessions",
      (row) => row.id === sessionId,
      {
        id: sessionId,
        source,
        external_session_id: String(sessionInput.id),
        parent_external_session_id: sessionInput.parent_id ?? null,
        parent_capture_session_id: parent?.id ?? null,
        project_id: project.id,
        run_id: run.id,
        title: redactSecrets(sessionInput.title ?? ""),
        cwd: sessionInput.cwd ?? "",
        source_path: sessionInput.source_path ?? "",
        model: sessionInput.model ?? "",
        agent: sessionInput.agent ?? source,
        status: sessionInput.status ?? "active",
        historical,
        last_message_at: sessionInput.updated_at ?? nowIso(),
        metadata: sessionInput.metadata ?? {}
      },
      "cps"
    );
    await this.services.events.publish("capture.session_discovered", {
      project_id: project.id,
      capture_session: captureSession
    });

    const ordered = [...(input.turns ?? [])].sort((a, b) =>
      String(a.created_at ?? "").localeCompare(String(b.created_at ?? ""))
    );
    let archived;
    if (typeof this.services.store.createMany === "function") {
      archived = await this.#ingestTurnBatch({
        project,
        run,
        captureSession,
        inputs: ordered,
        historical
      });
    } else {
      archived = [];
      for (const item of ordered) {
        const turn = await this.#ingestTurn({
          project,
          run,
          captureSession,
          input: item,
          historical
        });
        if (turn) archived.push(turn);
      }
    }
    if (sessionInput.status === "completed") {
      run = await this.services.store.update("runs", run.id, {
        status: "completed",
        completed_at: sessionInput.updated_at ?? nowIso()
      });
    }
    if (archived.length) {
      this.services.gitScheduler.schedule(project.id);
      await this.services.dashboard.write();
    }
    return { project, run, capture_session: captureSession, turns: archived };
  }

  async #ingestTurnBatch({
    project,
    run,
    captureSession,
    inputs,
    historical
  }) {
    const allExisting = await this.services.store.list("turns");
    const existingIds = new Set(allExisting.map((row) => row.id));
    const seen = new Set();
    const priorCount = allExisting.filter((row) => row.run_id === run.id).length;
    const rows = [];
    for (const input of inputs) {
      const role =
        input.role === "assistant" || input.role === "agent"
          ? "agent"
          : input.role;
      if (!["user", "agent"].includes(role) || input.final === false) continue;
      const content = redactSecrets(String(input.content ?? "").trim());
      if (!content) continue;
      const externalMessageId =
        input.id ??
        hash(
          `${input.created_at ?? ""}:${role}:${content}:${input.source_path ?? ""}`
        );
      const externalKey = `${captureSession.source}:${captureSession.external_session_id}:${externalMessageId}`;
      const turnId = deterministicId("turn", externalKey);
      if (existingIds.has(turnId) || seen.has(turnId)) continue;
      seen.add(turnId);
      rows.push({
        id: turnId,
        project_id: project.id,
        run_id: run.id,
        sequence: priorCount + rows.length + 1,
        role,
        agent: input.agent ?? captureSession.agent,
        model: input.model ?? captureSession.model,
        author_id: role === "user" ? this.config.localAdmin : null,
        content,
        execution_summary: redactSecrets(input.execution_summary ?? ""),
        status: "completed",
        classification: "internal",
        fact_status: "confirmed",
        sources: input.sources ?? [],
        usage: input.usage ?? {},
        capture_source: captureSession.source,
        capture_session_id: captureSession.id,
        external_session_id: captureSession.external_session_id,
        external_message_id: String(externalMessageId),
        parent_external_message_id: input.parent_id ?? null,
        source_path: input.source_path ?? captureSession.source_path,
        source_hash: hash(content, 64),
        historical,
        attachments: input.attachments ?? [],
        created_at: input.created_at ?? nowIso()
      });
    }
    if (!rows.length) return [];
    const created = await this.services.store.createMany("turns", rows, "turn");
    const archivePatches = [];
    for (const turn of created) {
      const archivePath = await this.services.archive.writeTurn({
        projectId: project.id,
        run,
        turn
      });
      archivePatches.push({ id: turn.id, patch: { archive_path: archivePath } });
    }
    const archived = await this.services.store.updateMany(
      "turns",
      archivePatches
    );
    for (const turn of archived) {
      await this.services.events.publish("capture.turn_archived", {
        project_id: project.id,
        capture_session_id: captureSession.id,
        run_id: run.id,
        turn_id: turn.id,
        role: turn.role,
        archive_path: turn.archive_path,
        historical
      });
      if (turn.role === "user" && !historical) {
        await this.#createTaskCandidate(project, run, turn, historical);
      }
    }
    if (historical) {
      await this.#createHistoricalTaskCandidates(
        project,
        run,
        archived.filter((turn) => turn.role === "user")
      );
    }
    return archived;
  }

  async #createHistoricalTaskCandidates(project, run, turns) {
    const actionable = turns.filter((turn) => ACTIONABLE.test(turn.content));
    if (!actionable.length) return [];
    const existing = new Set(
      (await this.services.store.list("tasks")).map((task) => task.id)
    );
    const rows = [];
    for (const turn of actionable) {
      const taskId = deterministicId("task", `capture:${turn.id}`);
      if (existing.has(taskId)) continue;
      const taskPath = path.join(
        this.config.projectsPath,
        project.id,
        "tasks",
        `capture-${turn.id}.md`
      );
      rows.push({
        id: taskId,
        project_id: project.id,
        title: titleFor(turn.content),
        description: turn.content.slice(0, 8000),
        status: "review",
        priority: "normal",
        assigned_agent: "codex",
        created_by: this.config.localAdmin,
        source_turn_id: turn.id,
        source_run_id: run.id,
        source_path: taskPath,
        automation: "review",
        confidence: 0.7,
        inference_reason: "Imported historical request; review required.",
        sensitive: SENSITIVE.test(turn.content),
        historical: true,
        turn
      });
    }
    if (!rows.length) return [];
    const storedRows = rows.map(({ turn: _turn, ...row }) => row);
    const created = await this.services.store.createMany(
      "tasks",
      storedRows,
      "task"
    );
    for (const row of rows) {
      await fs.mkdir(path.dirname(row.source_path), { recursive: true });
      await fs.writeFile(
        row.source_path,
        `${toFrontmatter({
          project_id: project.id,
          type: "task",
          status: "review",
          automation: "review",
          pipeline: "delivery",
          depth: "normal",
          priority: "normal",
          max_cost_usd: 1,
          confidence: 0.7,
          sensitive: row.sensitive,
          historical: true,
          source_run_id: run.id,
          source_turn_id: row.turn.id,
          created_at: nowIso()
        })}# ${row.title}\n\n${row.turn.content}\n\n## Inferencia\n\nImported historical request; review required.\n`,
        "utf8"
      );
      await this.services.events.publish("capture.task_candidate_created", {
        project_id: project.id,
        task: created.find((task) => task.id === row.id),
        confidence: 0.7,
        automatic: false
      });
    }
    return created;
  }

  async assignSession(captureSessionId, projectId, userId) {
    const session = await this.services.store.get(
      "capture_sessions",
      captureSessionId
    );
    if (!session) {
      throw Object.assign(new Error("Capture session not found"), {
        status: 404
      });
    }
    const project = await this.services.store.get("projects", projectId);
    if (!project) {
      throw Object.assign(new Error("Target project not found"), {
        status: 404
      });
    }
    const updated = await this.services.store.update(
      "capture_sessions",
      session.id,
      {
        assigned_project_id: projectId,
        assigned_by: userId,
        assigned_at: nowIso()
      }
    );
    await this.services.events.publish("capture.session_assigned", {
      project_id: projectId,
      capture_session_id: session.id,
      previous_project_id: session.project_id
    });
    return updated;
  }

  async #ingestTurn({ project, run, captureSession, input, historical }) {
    const role =
      input.role === "assistant" || input.role === "agent" ? "agent" : input.role;
    if (!["user", "agent"].includes(role) || input.final === false) return null;
    const content = redactSecrets(String(input.content ?? "").trim());
    if (!content) return null;
    const externalMessageId =
      input.id ??
      hash(
        `${input.created_at ?? ""}:${role}:${content}:${input.source_path ?? ""}`
      );
    const externalKey = `${captureSession.source}:${captureSession.external_session_id}:${externalMessageId}`;
    const turnId = deterministicId("turn", externalKey);
    const existing = await this.services.store.get("turns", turnId);
    if (existing) return null;
    const prior = await this.services.store.list(
      "turns",
      (row) => row.run_id === run.id
    );
    const sourceHash = hash(content, 64);
    const turn = await this.services.store.create(
      "turns",
      {
        id: turnId,
        project_id: project.id,
        run_id: run.id,
        sequence: prior.length + 1,
        role,
        agent: input.agent ?? captureSession.agent,
        model: input.model ?? captureSession.model,
        author_id: role === "user" ? this.config.localAdmin : null,
        content,
        execution_summary: redactSecrets(input.execution_summary ?? ""),
        status: "completed",
        classification: "internal",
        fact_status: "confirmed",
        sources: input.sources ?? [],
        usage: input.usage ?? {},
        capture_source: captureSession.source,
        capture_session_id: captureSession.id,
        external_session_id: captureSession.external_session_id,
        external_message_id: String(externalMessageId),
        parent_external_message_id: input.parent_id ?? null,
        source_path: input.source_path ?? captureSession.source_path,
        source_hash: sourceHash,
        historical,
        attachments: input.attachments ?? [],
        created_at: input.created_at ?? nowIso()
      },
      "turn"
    );
    const archivePath = await this.services.archive.writeTurn({
      projectId: project.id,
      run,
      turn
    });
    const archived = await this.services.store.update("turns", turn.id, {
      archive_path: archivePath
    });
    await this.services.events.publish("capture.turn_archived", {
      project_id: project.id,
      capture_session_id: captureSession.id,
      run_id: run.id,
      turn_id: turn.id,
      role,
      archive_path: archivePath,
      historical
    });
    if (role === "user") {
      await this.#createTaskCandidate(project, run, archived, historical);
    }
    return archived;
  }

  async #createTaskCandidate(project, run, turn, historical) {
    if (!ACTIONABLE.test(turn.content)) return null;
    let classification = {
      actionable: true,
      confidence: historical ? 0.7 : 0.65,
      title: titleFor(turn.content),
      pipeline: "delivery",
      reason: historical
        ? "Imported historical request; review required."
        : "Actionable intent detected without measured classifier.",
      sensitive: SENSITIVE.test(turn.content)
    };
    classification.objective = turn.content.slice(0, 2000);
    classification.acceptance_criteria = [
      "Deliver the requested outcome with verifiable evidence"
    ];
    if (!historical) {
      let reservation;
      try {
        reservation = await this.services.ledger.reserve({
          projectId: project.id,
          runId: run.id,
          model: "brain-fast",
          amountUsd: this.config.captureClassificationReserveUsd,
          maxRunUsd: 1
        });
        const response = await this.services.models.complete({
          model: "brain-fast",
          maxTokens: 300,
          temperature: 0,
          userId: this.config.localAdmin,
          messages: [
            {
              role: "system",
              content:
                "Classify whether the visible user message requests concrete work. Return JSON only: actionable boolean, confidence 0..1, title, objective, acceptance_criteria string array, pipeline research|organize|delivery, sensitive boolean, reason. Sensitive includes auth, permissions, secrets, payments, deletion, destructive migrations, production or security."
            },
            { role: "user", content: turn.content.slice(0, 6000) }
          ],
          projectId: project.id,
          capability: "classify"
        });
        classification = parseClassification(response.content);
        await this.services.ledger.settle(reservation.id, {
          provider: "deepseek",
          model: response.model,
          upstream_model: response.upstream_model,
          ...response.usage
        });
      } catch (error) {
        if (reservation) {
          await this.services.ledger.release(
            reservation.id,
            `capture classifier failed: ${error.message}`
          );
        }
        await this.services.events.publish("capture.classification_skipped", {
          project_id: project.id,
          turn_id: turn.id,
          reason: error.message
        });
      }
    }
    if (!classification.actionable || classification.confidence < 0.65) {
      return null;
    }
    const policies = await this.services.store.list(
      "automation_policies",
      (row) => row.project_id === project.id
    );
    const canAutoRun =
      !historical &&
      !classification.sensitive &&
      classification.confidence >= 0.9 &&
      policies[0]?.enabled === true;
    const cooperative = canAutoRun && policies[0]?.graph_enabled === true;
    const automation = canAutoRun
      ? cooperative
        ? "cooperative"
        : "auto"
      : "review";
    const status = canAutoRun ? "ready" : "review";
    const taskId = deterministicId("task", `capture:${turn.id}`);
    const taskPath = path.join(
      this.config.projectsPath,
      project.id,
      "tasks",
      `capture-${turn.id}.md`
    );
    const existing = await this.services.store.get("tasks", taskId);
    if (existing) return existing;
    const task = await this.services.store.create(
      "tasks",
      {
        id: taskId,
        project_id: project.id,
        title: classification.title,
        description: turn.content.slice(0, 8000),
        status,
        priority: "normal",
        assigned_agent:
          classification.pipeline === "delivery" ? "codex" : "deepseek",
        created_by: this.config.localAdmin,
        source_turn_id: turn.id,
        source_run_id: run.id,
        source_path: taskPath,
        automation,
        objective: classification.objective,
        acceptance_criteria: classification.acceptance_criteria,
        capabilities:
          classification.pipeline === "delivery"
            ? ["code", "tests", "review"]
            : [classification.pipeline, "review"],
        confidence: classification.confidence,
        inference_reason: classification.reason,
        sensitive: classification.sensitive,
        historical
      },
      "task"
    );
    await fs.mkdir(path.dirname(taskPath), { recursive: true });
    await fs.writeFile(
      taskPath,
      `${toFrontmatter({
        project_id: project.id,
        type: "task",
        status,
        automation,
        objective: classification.objective,
        acceptance_criteria: classification.acceptance_criteria,
        capabilities:
          classification.pipeline === "delivery"
            ? ["code", "tests", "review"]
            : [classification.pipeline, "review"],
        pipeline: classification.pipeline,
        depth: "normal",
        priority: "normal",
        max_cost_usd: cooperative
          ? this.config.defaultAutomationRunBudgetUsd
          : 1,
        confidence: classification.confidence,
        sensitive: classification.sensitive,
        historical,
        source_run_id: run.id,
        source_turn_id: turn.id,
        created_at: nowIso()
      })}# ${classification.title}\n\n${turn.content}\n\n## Inferencia\n\n${classification.reason}\n`,
      "utf8"
    );
    await this.services.events.publish("capture.task_candidate_created", {
      project_id: project.id,
      task,
      confidence: classification.confidence,
      automatic: canAutoRun
    });
    if (canAutoRun) {
      try {
        await this.services.workflows.triggerTask(taskPath);
      } catch (error) {
        await this.services.store.update("tasks", task.id, {
          status: "review",
          automation: "review",
          error: error.message
        });
        await this.services.events.publish("capture.failed", {
          project_id: project.id,
          source: "task-trigger",
          task_id: task.id,
          error: error.message
        });
      }
    }
    return task;
  }
}
