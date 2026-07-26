import fs from "node:fs/promises";
import path from "node:path";

const IGNORED = new Set([
  ".git",
  ".sharedbrain",
  ".obsidian",
  ".voicetree",
  "node_modules",
  "ctx-nodes"
]);

function tokenize(text) {
  return [
    ...new Set(
      String(text)
        .toLocaleLowerCase("pt-BR")
        .normalize("NFD")
        .replace(/\p{Diacritic}/gu, "")
        .split(/[^a-z0-9_]+/)
        .filter((token) => token.length > 2)
    )
  ];
}

async function markdownFiles(root) {
  const results = [];
  async function visit(directory) {
    let entries;
    try {
      entries = await fs.readdir(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (IGNORED.has(entry.name)) continue;
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) await visit(full);
      else if (entry.isFile() && entry.name.endsWith(".md")) results.push(full);
    }
  }
  await visit(root);
  return results;
}

export class SearchService {
  constructor(config) {
    this.config = config;
  }

  async search({ projectId, query, includeShared = true, limit = 20 }) {
    if (!projectId) throw new Error("projectId is required");
    const scopes = [
      {
        scope: "project",
        root: path.join(this.config.projectsPath, projectId)
      }
    ];
    if (includeShared) scopes.push({ scope: "shared", root: this.config.sharedPath });
    const queryTokens = tokenize(query);
    const hits = [];

    for (const scope of scopes) {
      for (const filePath of await markdownFiles(scope.root)) {
        const content = await fs.readFile(filePath, "utf8");
        const normalized = tokenize(content);
        const tokenSet = new Set(normalized);
        const matches = queryTokens.filter((token) => tokenSet.has(token));
        if (!matches.length) continue;
        const title =
          content.match(/^#\s+(.+)$/m)?.[1] ?? path.basename(filePath, ".md");
        hits.push({
          scope: scope.scope,
          project_id: scope.scope === "project" ? projectId : "shared",
          path: filePath,
          title,
          score: matches.length / Math.max(queryTokens.length, 1),
          matches,
          excerpt: content
            .replace(/^---[\s\S]*?---\s*/m, "")
            .replace(/\s+/g, " ")
            .slice(0, 320)
        });
      }
    }
    return hits.sort((a, b) => b.score - a.score).slice(0, limit);
  }
}

