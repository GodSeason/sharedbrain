import fs from "node:fs/promises";
import path from "node:path";
import { dateParts, nowIso } from "./ids.mjs";
import { redactSecrets } from "./redact.mjs";
import { toFrontmatter } from "./yaml.mjs";

function safeSegment(value) {
  return String(value).replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 100);
}

export class MarkdownArchive {
  constructor(config) {
    this.config = config;
  }

  async writeTurn({ projectId, run, turn }) {
    const { year, month } = dateParts(new Date(turn.created_at ?? Date.now()));
    const runId = safeSegment(run.id);
    const turnId = safeSegment(turn.id);
    const role = safeSegment(turn.role ?? "agent");
    const directory = path.join(
      this.config.projectsPath,
      safeSegment(projectId),
      "runs",
      year,
      month,
      runId
    );
    const filePath = path.join(
      directory,
      `${String(turn.sequence ?? 0).padStart(4, "0")}-${role}-${turnId}.md`
    );

    await fs.mkdir(directory, { recursive: true });
    const content = `${toFrontmatter({
      project_id: projectId,
      run_id: run.id,
      turn_id: turn.id,
      task_id: run.task_id ?? "",
      role: turn.role,
      agent: turn.agent ?? run.agent ?? "",
      model: turn.model ?? run.model ?? "",
      author_id: turn.author_id ?? "",
      classification: turn.classification ?? "internal",
      status: turn.status ?? "completed",
      fact_status: turn.fact_status ?? "confirmed",
      created_at: turn.created_at ?? nowIso(),
      input_tokens: turn.usage?.input_tokens ?? 0,
      output_tokens: turn.usage?.output_tokens ?? 0,
      cost_usd: turn.usage?.cost_usd ?? 0,
      sources: turn.sources ?? [],
      capture_source: turn.capture_source ?? run.capture_source ?? "",
      external_session_id:
        turn.external_session_id ?? run.external_session_id ?? "",
      external_message_id: turn.external_message_id ?? "",
      parent_session_id: run.parent_external_session_id ?? "",
      source_path: turn.source_path ?? run.source_path ?? "",
      source_hash: turn.source_hash ?? ""
    })}# ${turn.role === "user" ? "Prompt" : "Response"}\n\n${redactSecrets(
      turn.content ?? ""
    )}\n\n## Execution\n\n${redactSecrets(
      turn.execution_summary ?? "No tool execution recorded."
    )}\n`;

    try {
      await fs.writeFile(filePath, content, {
        encoding: "utf8",
        flag: "wx"
      });
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    return filePath;
  }

  async writeKnowledge({ projectId, knowledge }) {
    const scopeRoot =
      projectId === "shared"
        ? this.config.sharedPath
        : path.join(this.config.projectsPath, safeSegment(projectId));
    const directory = path.join(scopeRoot, "knowledge");
    const filePath = path.join(directory, `${safeSegment(knowledge.id)}.md`);
    await fs.mkdir(directory, { recursive: true });
    const content = `${toFrontmatter({
      project_id: projectId,
      knowledge_id: knowledge.id,
      type: "knowledge",
      classification: knowledge.classification ?? "internal",
      fact_status: knowledge.fact_status ?? "confirmed",
      source_project_id: knowledge.source_project_id ?? projectId,
      source_run_id: knowledge.source_run_id ?? "",
      validation: knowledge.validation ?? [],
      limitations: knowledge.limitations ?? [],
      created_at: knowledge.created_at ?? nowIso()
    })}# ${redactSecrets(knowledge.title)}\n\n${redactSecrets(
      knowledge.content
    )}\n`;
    await fs.writeFile(filePath, content, "utf8");
    return filePath;
  }
}
