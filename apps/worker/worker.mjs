import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { loadConfig } from "../../packages/core/src/config.mjs";
import { nowIso } from "../../packages/core/src/ids.mjs";
import { createServices } from "../../packages/core/src/services.mjs";

const config = loadConfig();
const services = createServices(config);
await services.store.init();
const workerId = `${os.hostname()}-${process.pid}`;
let stopped = false;
const activeJobs = new Set();
const activeProjectJobs = new Map();

function isAutomationJob(job) {
  return [
    "workflow.execute",
    "graph.workflow.plan",
    "graph.node.execute",
    "graph.task.evaluate",
    "coordinator.handoff",
    "coordinator.origin-delivery"
  ].includes(job.type);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function collectAgentText(events) {
  const deltas = [];
  let final = "";
  for (const event of events) {
    if (
      event.method === "item/agentMessage/delta" ||
      event.method === "item/agent_message/delta"
    ) {
      deltas.push(event.params?.delta ?? event.params?.text ?? "");
    }
    if (
      event.method === "item/completed" &&
      ["agentMessage", "agent_message"].includes(event.params?.item?.type)
    ) {
      final =
        event.params.item.text ??
        event.params.item.content?.map?.((part) => part.text ?? "").join("") ??
        final;
    }
  }
  return final || deltas.join("") || "Codex completed without a visible message.";
}

function summarizeExecution(events) {
  const counts = new Map();
  for (const event of events) {
    const key = event.method ?? "unknown";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([key, count]) => `- ${key}: ${count}`)
    .join("\n");
}

async function runCodex(job) {
  const run = await services.store.get("runs", job.payload.run_id);
  if (!run) throw new Error(`Run not found: ${job.payload.run_id}`);
  await services.policy.assertExecutionAllowed({
    projectId: run.project_id,
    agent: run.agent
  });
  await services.store.update("runs", run.id, {
    status: "running",
    started_at: nowIso(),
    worker_id: workerId
  });
  await services.events.publish("run.started", run);

  const context = await services.search.search({
    projectId: run.project_id,
    query: run.prompt,
    includeShared: true,
    limit: 8
  });
  const project = await services.store.get("projects", run.project_id);
  const cwd = project?.working_directory ?? config.root;
  const contextBlock = context.length
    ? context
        .map((hit) => `SOURCE: ${hit.path}\n${hit.excerpt}`)
        .join("\n\n")
    : "No matching project context was found.";
  const prompt = `You are executing a SharedBrain task.

IMMUTABLE PROJECT_ID: ${run.project_id}
You may read only this project and shared reusable knowledge.
Do not read another project directory.
Store no secrets or hidden reasoning.
Your final response must cite files, commands, tests, or runs used.
Label material claims as confirmed, inferred, or proposed.

TASK:
${run.prompt}

RETRIEVED CONTEXT:
${contextBlock}`;

  const codexEnvironment = {
    SHAREDBRAIN_PROJECT_ID: run.project_id,
    SHAREDBRAIN_RUN_ID: run.id
  };
  if (config.liteLlmApiKey) {
    codexEnvironment.CODEX_HOME = path.join(
      config.root,
      ".sharedbrain",
      "codex"
    );
    codexEnvironment.LITELLM_API_KEY = config.liteLlmApiKey;
  }
  const codex = services.createCodex({
    cwd,
    model: run.model,
    env: codexEnvironment
  });
  try {
    const output = await codex.runTurn({ prompt, cwd, model: run.model });
    const text = collectAgentText(output.events);
    const turn = await services.store.create(
      "turns",
      {
        project_id: run.project_id,
        run_id: run.id,
        sequence: 2,
        role: "agent",
        agent: "codex",
        model: run.model,
        content: text,
        execution_summary: summarizeExecution(output.events),
        sources: context.map((hit) => hit.path),
        status: "completed",
        classification: run.classification,
        usage: output.result?.turn?.usage ?? output.result?.usage ?? {}
      },
      "turn"
    );
    const archivePath = await services.archive.writeTurn({
      projectId: run.project_id,
      run,
      turn
    });
    await services.store.update("turns", turn.id, { archive_path: archivePath });
    const completed = await services.store.update("runs", run.id, {
      status: "completed",
      completed_at: nowIso(),
      codex_thread_id: output.threadId,
      result_turn_id: turn.id
    });
    await services.events.publish("run.completed", completed);
    return { run_id: run.id, turn_id: turn.id, archive_path: archivePath };
  } catch (error) {
    const failed = await services.store.update("runs", run.id, {
      status: "failed",
      failed_at: nowIso(),
      error: error.message
    });
    await services.events.publish("run.failed", failed);
    throw error;
  } finally {
    await codex.stop();
  }
}

async function runInternal(job) {
  const run = await services.store.get("runs", job.payload.run_id);
  if (!run) throw new Error(`Run not found: ${job.payload.run_id}`);
  await services.store.update("runs", run.id, {
    status: "running",
    started_at: nowIso(),
    worker_id: workerId
  });
  const turn = await services.store.create(
    "turns",
    {
      project_id: run.project_id,
      run_id: run.id,
      sequence: 2,
      role: "agent",
      agent: "system",
      model: "deterministic-smoke",
      content:
        "Confirmed: the SharedBrain worker leased the job, preserved project isolation, and archived this visible response.",
      execution_summary: "- deterministic local smoke handler: passed",
      sources: [
        path.join(
          config.projectsPath,
          run.project_id,
          "overview",
          "README.md"
        )
      ],
      status: "completed",
      classification: run.classification,
      usage: { input_tokens: 0, output_tokens: 0, cost_usd: 0 }
    },
    "turn"
  );
  const archivePath = await services.archive.writeTurn({
    projectId: run.project_id,
    run,
    turn
  });
  await services.store.update("turns", turn.id, { archive_path: archivePath });
  const completed = await services.store.update("runs", run.id, {
    status: "completed",
    completed_at: nowIso(),
    result_turn_id: turn.id
  });
  await services.events.publish("run.completed", completed);
  return { run_id: run.id, turn_id: turn.id, archive_path: archivePath };
}

async function runDeployment(job) {
  const deployment = await services.store.get(
    "deployments",
    job.payload.deployment_id
  );
  if (!deployment) throw new Error("Deployment not found");
  if (!deployment.health_url || !deployment.rollback_command) {
    throw new Error("Deployment requires health_url and rollback_command");
  }
  throw new Error(
    "No project deployment adapter is configured. The job remains auditable and will retry."
  );
}

async function processJob(job) {
  if (job.type === "codex.run") return runCodex(job);
  if (job.type === "system.run") return runInternal(job);
  if (job.type === "workflow.execute") {
    return services.workflowRunner.execute(job.payload.workflow_id);
  }
  if (job.type === "graph.workflow.plan") {
    return services.graph.plan(job.payload.workflow_id);
  }
  if (job.type === "graph.node.execute") {
    return services.graph.executeNode(job.payload.graph_node_id);
  }
  if (job.type === "graph.task.evaluate") {
    return services.graph.evaluateTask(job.payload.task_path, {
      historical: job.payload.historical === true
    });
  }
  if (job.type === "coordinator.handoff") {
    return services.coordinators.process(job.payload.handoff_id);
  }
  if (job.type === "coordinator.origin-delivery") {
    return services.coordinators.deliverOrigin(job.payload.handoff_id);
  }
  if (job.type === "git.sync") return services.git.commitPending();
  if (job.type === "deployment.run") return runDeployment(job);
  throw new Error(`Unknown job type: ${job.type}`);
}

async function compactJobs() {
  const summary = await services.queue.compactCompleted({ keep: 50 });
  if (!summary.removed) return;
  await fs.mkdir(config.generatedPath, { recursive: true });
  const reportPath = path.join(config.generatedPath, "Job Retention.md");
  let previousRemoved = 0;
  let previousByType = {};
  try {
    const previous = await fs.readFile(reportPath, "utf8");
    previousRemoved = Number(
      previous.match(/Jobs compactados: (\d+)/)?.[1] ?? 0
    );
    previousByType = JSON.parse(
      previous.match(/Tipos removidos: (\{.*\})/)?.[1] ?? "{}"
    );
  } catch {}
  const byType = { ...previousByType };
  for (const [type, count] of Object.entries(summary.by_type ?? {})) {
    byType[type] = Number(byType[type] ?? 0) + Number(count);
  }
  await fs.writeFile(
    reportPath,
    `---
type: generated-operational-summary
generated_at: ${summary.compacted_at}
---
# Job Retention

- Jobs compactados: ${previousRemoved + summary.removed}
- Jobs concluídos preservados: ${summary.kept}
- Tipos removidos: ${JSON.stringify(byType)}
`,
    "utf8"
  );
}

async function executeLeased(job) {
  const automation = isAutomationJob(job);
  if (automation) {
    activeProjectJobs.set(
      job.project_id,
      Number(activeProjectJobs.get(job.project_id) ?? 0) + 1
    );
  }
  const heartbeat = setInterval(
    () => services.queue.heartbeat(job.id, workerId).catch(() => {}),
    20000
  );
  try {
    const result = await processJob(job);
    await services.queue.complete(job.id, workerId, result);
  } catch (error) {
    console.error(`Job ${job.id} failed:`, error.message);
    await services.queue.fail(job.id, workerId, error);
  } finally {
    clearInterval(heartbeat);
    if (automation) {
      const next = Number(activeProjectJobs.get(job.project_id) ?? 1) - 1;
      if (next > 0) activeProjectJobs.set(job.project_id, next);
      else activeProjectJobs.delete(job.project_id);
    }
  }
}

async function loop() {
  console.log(`SharedBrain worker ${workerId} started`);
  await compactJobs();
  while (!stopped) {
    if (activeJobs.size >= config.workflowGlobalConcurrency) {
      await Promise.race(activeJobs);
      continue;
    }
    const job = await services.queue.lease(workerId);
    if (!job) {
      await sleep(750);
      continue;
    }
    if (
      isAutomationJob(job) &&
      Number(activeProjectJobs.get(job.project_id) ?? 0) >=
        config.workflowProjectConcurrency
    ) {
      await services.queue.release(job.id, workerId, 2000);
      continue;
    }
    const task = executeLeased(job).finally(() => activeJobs.delete(task));
    activeJobs.add(task);
  }
  await Promise.allSettled(activeJobs);
}

process.on("SIGINT", () => {
  stopped = true;
});
process.on("SIGTERM", () => {
  stopped = true;
});
await loop();
