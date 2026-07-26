import fs from "node:fs/promises";
import path from "node:path";
import { nowIso } from "./ids.mjs";
import { redactSecrets } from "./redact.mjs";
import { assertSandboxPath } from "./sandbox-config.mjs";
import { toFrontmatter } from "./yaml.mjs";

function safe(value) {
  return String(value).replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120);
}

export class SandboxArchive {
  constructor(config) {
    this.config = config;
  }

  async write({
    projectId,
    collection,
    id,
    title,
    body,
    attributes = {},
    immutable = true
  }) {
    const directory = assertSandboxPath(
      this.config,
      path.join(
        this.config.projectsPath,
        safe(projectId),
        safe(collection)
      )
    );
    const filePath = assertSandboxPath(
      this.config,
      path.join(directory, `${safe(id)}.md`)
    );
    await fs.mkdir(directory, { recursive: true });
    const content = `${toFrontmatter({
      project_id: projectId,
      type: collection,
      id,
      synthetic: true,
      created_at: attributes.created_at ?? nowIso(),
      ...attributes
    })}# ${redactSecrets(title)}\n\n${redactSecrets(body)}\n`;
    try {
      await fs.writeFile(filePath, content, {
        encoding: "utf8",
        flag: immutable ? "wx" : "w"
      });
    } catch (error) {
      if (!(immutable && error.code === "EEXIST")) throw error;
    }
    return filePath;
  }
}
