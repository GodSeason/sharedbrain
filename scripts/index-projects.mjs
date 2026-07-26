#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { loadConfig } from "../packages/core/src/config.mjs";
import { createServices } from "../packages/core/src/services.mjs";
import { redactSecrets } from "../packages/core/src/redact.mjs";
import { toFrontmatter } from "../packages/core/src/yaml.mjs";

const config = loadConfig();
const services = createServices(config);
const sourceRoot = process.env.CLAUDE_PROJECTS_ROOT ?? "D:\\Claude Projects";
const legacyRoot =
  process.env.LEGACY_OBSIDIAN_ROOT ??
  "C:\\Users\\Pedro\\Documents\\Obsidian Vault\\Projetos Claude";
const legacyVault = path.dirname(legacyRoot);

const legacyMap = new Map([
  ["belleprime", "01 - BellePrime.md"],
  ["max-titanium-promo", "02 - Max Titanium Promo.md"],
  ["okx-trading-bot", "03 - OKX Trading Bot.md"],
  ["openclaw", "04 - OpenClaw.md"],
  ["opensquad", "05 - OpenSquad.md"],
  ["shopify-tracking-hub", "07 - Shopify Tracking Hub.md"],
  ["thepix", "08 - ThePix.md"],
  ["web-cloner", "09 - Web Cloner.md"],
  ["supabase", "10 - Supabase Local.md"]
]);

function slug(value) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function run(command, args, cwd) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true
    });
    let stdout = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.on("error", () => resolve(""));
    child.on("close", () => resolve(stdout.trim()));
  });
}

async function firstExisting(root, names) {
  for (const name of names) {
    try {
      return {
        name,
        content: await fs.readFile(path.join(root, name), "utf8")
      };
    } catch {}
  }
  return null;
}

async function inventory(root) {
  const counts = new Map();
  let files = 0;
  async function visit(directory, depth = 0) {
    if (depth > 6 || files >= 10000) return;
    let entries;
    try {
      entries = await fs.readdir(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (
        entry.name === ".git" ||
        entry.name === "node_modules" ||
        entry.name === ".venv" ||
        entry.name === "dist" ||
        entry.name === "build"
      ) continue;
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) await visit(full, depth + 1);
      else if (entry.isFile()) {
        files += 1;
        const extension = path.extname(entry.name).toLowerCase() || "[no extension]";
        counts.set(extension, (counts.get(extension) ?? 0) + 1);
      }
    }
  }
  await visit(root);
  return {
    files,
    extensions: [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
  };
}

async function describeProject(name, codeRoot) {
  const projectId = slug(name);
  const contextRoot = path.join(config.projectsPath, projectId);
  for (const directory of [
    "overview", "architecture", "decisions", "tasks", "knowledge",
    "incidents", "artifacts", "runs"
  ]) {
    await fs.mkdir(path.join(contextRoot, directory), { recursive: true });
  }

  const [branch, remote, commit, readme, manifest, stats] = await Promise.all([
    run("git", ["branch", "--show-current"], codeRoot),
    run("git", ["remote", "get-url", "origin"], codeRoot),
    run("git", ["log", "-1", "--format=%H|%cI|%s"], codeRoot),
    firstExisting(codeRoot, ["README.md", "readme.md", "README.MD"]),
    firstExisting(codeRoot, ["package.json", "pyproject.toml", "Cargo.toml"]),
    inventory(codeRoot)
  ]);

  let manifestSummary = "Nenhum manifesto principal detectado.";
  if (manifest?.name === "package.json") {
    try {
      const parsed = JSON.parse(manifest.content);
      manifestSummary = [
        `- Pacote: ${parsed.name ?? "sem nome"}`,
        `- Scripts: ${Object.keys(parsed.scripts ?? {}).join(", ") || "nenhum"}`,
        `- Dependencias diretas: ${Object.keys(parsed.dependencies ?? {}).length}`,
        `- Dependencias de desenvolvimento: ${Object.keys(parsed.devDependencies ?? {}).length}`
      ].join("\n");
    } catch {
      manifestSummary = "- package.json detectado, mas nao foi possivel interpretar.";
    }
  } else if (manifest) {
    manifestSummary = `- Manifesto detectado: ${manifest.name}`;
  }

  const overview = `${toFrontmatter({
    project_id: projectId,
    type: "generated-context",
    source_directory: codeRoot,
    generated_at: new Date().toISOString(),
    fact_status: "confirmed"
  })}# ${name}

## Identidade

- Projeto: ${projectId}
- Codigo-fonte: ${codeRoot}
- Contexto SharedBrain: ${contextRoot}
- Branch atual: ${branch || "nao detectada"}
- Remote: ${remote || "nao configurado"}
- Ultimo commit: ${commit || "nao detectado"}

## Inventario tecnico

- Arquivos considerados: ${stats.files}
- Extensoes predominantes: ${stats.extensions
    .map(([extension, count]) => `${extension} (${count})`)
    .join(", ") || "nenhuma"}
${manifestSummary}

## Contexto do README

${redactSecrets(
  readme?.content.slice(0, 5000) ||
    "README nao encontrado. O contexto deve ser refinado por uma execucao do agente."
)}

## Regras de isolamento

- Buscar primeiro neste projeto.
- Consultar \`shared/\` somente para reutilizacao autorizada.
- Nunca consultar outro projeto implicitamente.
- Citar arquivo, commit ou run ao afirmar fatos.
`;
  await fs.writeFile(
    path.join(contextRoot, "overview", "generated-context.md"),
    overview,
    "utf8"
  );

  const legacyName = legacyMap.get(projectId);
  if (legacyName) {
    try {
      const legacy = await fs.readFile(path.join(legacyRoot, legacyName), "utf8");
      await fs.writeFile(
        path.join(contextRoot, "knowledge", "legacy-obsidian.md"),
        `${toFrontmatter({
          project_id: projectId,
          type: "legacy-context",
          source: path.join(legacyRoot, legacyName),
          imported_at: new Date().toISOString(),
          classification: "internal"
        })}${redactSecrets(legacy)}`,
        "utf8"
      );
    } catch {}
  }

  await fs.writeFile(
    path.join(contextRoot, "project.yaml"),
    [
      `id: ${projectId}`,
      `name: "${name.replaceAll('"', '\\"')}"`,
      "classification: internal",
      "status: active",
      `working_directory: "${codeRoot.replaceAll("\\", "\\\\")}"`,
      `context_directory: "${contextRoot.replaceAll("\\", "\\\\")}"`,
      "budget_per_run_usd: 10",
      "budget_per_day_usd: 50",
      "allowed_providers:",
      "  - litellm",
      `allowed_models:\n  - ${config.defaultModel}`,
      ""
    ].join("\n"),
    "utf8"
  );

  await services.store.upsert(
    "projects",
    (project) => project.id === projectId,
    {
      id: projectId,
      name,
      classification: "internal",
      status: "active",
      working_directory: codeRoot,
      context_directory: contextRoot,
      budget_per_run_usd: 10,
      budget_per_day_usd: 50,
      allowed_providers: ["litellm"],
      allowed_models: [config.defaultModel]
    },
    "prj"
  );
  await services.store.upsert(
    "memberships",
    (membership) =>
      membership.project_id === projectId &&
      membership.user_id === config.localAdmin,
    {
      project_id: projectId,
      user_id: config.localAdmin,
      role: "owner"
    },
    "mem"
  );
  return projectId;
}

await services.store.init();
await fs.mkdir(path.join(config.root, "portfolio"), { recursive: true });
await fs.mkdir(path.join(config.root, "system", "legacy"), { recursive: true });
try {
  await fs.copyFile(
    path.join(legacyVault, "00 - Painel de Projetos.md"),
    path.join(config.root, "portfolio", "00 - Painel de Projetos.md")
  );
} catch {}
try {
  const systemEntries = await fs.readdir(path.join(legacyVault, "Sistema"), {
    withFileTypes: true
  });
  for (const entry of systemEntries) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
    await fs.copyFile(
      path.join(legacyVault, "Sistema", entry.name),
      path.join(config.root, "system", "legacy", entry.name)
    );
  }
} catch {}

const entries = await fs.readdir(sourceRoot, { withFileTypes: true });
const indexed = [];
for (const entry of entries.filter((item) => item.isDirectory() && !item.name.startsWith("."))) {
  indexed.push(await describeProject(entry.name, path.join(sourceRoot, entry.name)));
}
try {
  const validation = await fs.readFile(
    path.join(legacyVault, "Validacao do Play do VoiceTree concluida.md"),
    "utf8"
  );
  const destination = path.join(
    config.projectsPath,
    "voicetree",
    "knowledge",
    "play-validation.md"
  );
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, redactSecrets(validation), "utf8");
} catch {}
console.log(JSON.stringify({ sourceRoot, indexed }, null, 2));
