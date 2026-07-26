import fs from "node:fs/promises";
import path from "node:path";

function money(value) {
  return `$${Number(value ?? 0).toFixed(4)}`;
}

export class DashboardWriter {
  constructor(config, store, ledger) {
    this.config = config;
    this.store = store;
    this.ledger = ledger;
  }

  async write() {
    const [
      workflows,
      runs,
      approvals,
      projects,
      captureSources,
      captureSessions,
      graphNodes,
      terminals,
      coordinators,
      handoffs,
      globalUsage
    ] =
      await Promise.all([
        this.store.list("workflows"),
        this.store.list("runs"),
        this.store.list("approvals", (row) => row.status === "pending"),
        this.store.list("projects"),
        this.store.list("capture_sources"),
        this.store.list("capture_sessions"),
        this.store.list("graph_nodes"),
        this.store.list("agent_terminals"),
        this.store.list("project_coordinators"),
        this.store.list("handoffs"),
        this.ledger.summary()
      ]);
    const active = workflows.filter((workflow) =>
      ["queued", "planning", "executing", "validating"].includes(
        workflow.status
      )
    );
    const recent = [...workflows]
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .slice(0, 20);
    const projectRows = [];
    for (const project of projects) {
      const usage = await this.ledger.summary(project.id);
      projectRows.push(
        `| ${project.name} | ${money(usage.spent_usd)} | ${money(
          usage.reserved_usd
        )} | ${money(usage.limit_usd)} |`
      );
    }
    const content = `---
type: generated-dashboard
generated_at: ${new Date().toISOString()}
---
# SharedBrain Dashboard

## Resumo

- Workflows ativos: ${active.length}
- Runs registradas: ${runs.length}
- Sessoes capturadas: ${captureSessions.length}
- Fontes de captura online: ${captureSources.filter((source) => source.status === "online").length}/${captureSources.length}
- Aprovacoes pendentes: ${approvals.length}
- Nos cooperativos ativos: ${graphNodes.filter((node) => ["queued", "waiting_dependencies", "running", "reviewing", "integrating", "validating"].includes(node.status)).length}
- Terminais de agentes ativos: ${terminals.filter((terminal) => ["running", "idle"].includes(terminal.status)).length}
- Coordenadores ocupados: ${coordinators.filter((coordinator) => coordinator.status === "busy").length}
- Handoffs pendentes: ${handoffs.filter((handoff) => ["queued", "processing"].includes(handoff.status)).length}
- Gasto global hoje: ${money(globalUsage.spent_usd)}
- Reservado global hoje: ${money(globalUsage.reserved_usd)}
- Limite global diario: ${money(globalUsage.limit_usd)}

## Workflows recentes

| Projeto | Tarefa | Estado | Pipeline | Custo |
| --- | --- | --- | --- | ---: |
${recent
  .map(
    (workflow) =>
      `| ${workflow.project_id} | ${String(workflow.title ?? workflow.id).replaceAll("|", "\\|")} | ${workflow.status} | ${workflow.pipeline ?? ""} | ${money(workflow.cost_usd)} |`
  )
  .join("\n")}

## Grafo cooperativo

| Projeto | No | Agente | Estado | Dependencias |
| --- | --- | --- | --- | --- |
${graphNodes
  .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))
  .slice(0, 30)
  .map(
    (node) =>
      `| ${node.project_id} | ${String(node.title).replaceAll("|", "\\|")} | ${node.agent} | ${node.status} | ${(node.depends_on ?? []).join(", ")} |`
  )
  .join("\n")}

## Coordenadores

| Projeto | Estado | Thread Codex | Ultimo handoff |
| --- | --- | --- | --- |
${coordinators
  .map(
    (coordinator) =>
      `| ${coordinator.project_id} | ${coordinator.status} | ${coordinator.codex_thread_id ?? ""} | ${coordinator.last_handoff_id ?? ""} |`
  )
  .join("\n")}

## Capturas

| Fonte | Estado | Ultimo sinal |
| --- | --- | --- |
${captureSources
  .map(
    (source) =>
      `| ${source.name ?? source.id} | ${source.status} | ${source.last_seen_at ?? ""} |`
  )
  .join("\n")}

## Orcamentos

| Projeto | Gasto | Reservado | Limite diario |
| --- | ---: | ---: | ---: |
${projectRows.join("\n")}
`;
    await fs.mkdir(this.config.generatedPath, { recursive: true });
    const target = path.join(
      this.config.generatedPath,
      "SharedBrain Dashboard.md"
    );
    try {
      const existing = await fs.readFile(target, "utf8");
      const normalize = (value) =>
        value.replace(/^generated_at: .+$/m, "generated_at: <stable>");
      if (normalize(existing) === normalize(content)) return target;
    } catch {}
    const temporary = `${target}.${process.pid}.tmp`;
    await fs.writeFile(temporary, content, "utf8");
    await fs.rename(temporary, target);
    return target;
  }
}
