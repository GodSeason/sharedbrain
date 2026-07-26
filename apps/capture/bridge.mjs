import { loadConfig } from "../../packages/core/src/config.mjs";
import { createCaptureAdapters } from "../../packages/core/src/capture-adapters.mjs";
import { nowIso } from "../../packages/core/src/ids.mjs";
import { createServices } from "../../packages/core/src/services.mjs";

const config = loadConfig();
const services = createServices(config);
await services.store.init();
await services.capture.ensureVoiceTreeVisibility();
const adapters = createCaptureAdapters(services);
let stopping = false;
let running = false;
let timer;

async function cursorFor(source) {
  return (
    await services.store.list(
      "capture_cursors",
      (row) => row.source === source
    )
  )[0];
}

async function saveCursor(source, patch) {
  return services.store.upsert(
    "capture_cursors",
    (row) => row.source === source,
    { source, ...patch },
    "cur"
  );
}

async function scanAdapter(adapter, { forceHistorical = false } = {}) {
  const source = adapter.source;
  const cursor = await cursorFor(source);
  const historical =
    forceHistorical ||
    (config.captureBackfillOnStart && cursor?.initial_complete !== true);
  const since = historical
    ? 0
    : Math.max(0, Date.parse(cursor?.last_scan_at ?? 0) - 5000);
  try {
    const batches = await adapter.discover({ since, historical });
    let captured = 0;
    for (const batch of batches) {
      const result = await services.capture.ingest(
        { ...batch, historical },
        { historical }
      );
      captured += result.turns.length;
    }
    const health = await adapter.health();
    await services.capture.updateSource(
      batches[0]?.source ?? source,
      {
        name: batches[0]?.source_name ?? source,
        status: health.ok ? "online" : "unavailable",
        health,
        error: null
      }
    );
    await saveCursor(source, {
      last_scan_at: nowIso(),
      initial_complete: true,
      last_batch_count: batches.length,
      last_turn_count: captured,
      last_error: null
    });
    return { source, batches: batches.length, captured, historical };
  } catch (error) {
    await services.capture.updateSource(source, {
      status: "error",
      error: error.message
    });
    await saveCursor(source, {
      last_scan_at: nowIso(),
      last_error: error.message
    });
    await services.events.publish("capture.failed", {
      project_id: "sharedbrain",
      source,
      error: error.message
    });
    return { source, error: error.message };
  }
}

async function processRequests() {
  const requests = await services.store.list(
    "capture_requests",
    (row) => row.status === "pending"
  );
  for (const request of requests) {
    await services.store.update("capture_requests", request.id, {
      status: "running",
      started_at: nowIso()
    });
    const selected = request.source
      ? adapters.filter((adapter) => adapter.source === request.source)
      : adapters;
    const results = [];
    for (const adapter of selected) {
      results.push(
        await scanAdapter(adapter, {
          forceHistorical: request.action === "backfill"
        })
      );
    }
    await services.store.update("capture_requests", request.id, {
      status: "completed",
      completed_at: nowIso(),
      result: results
    });
  }
}

async function cycle() {
  if (running || stopping) return;
  running = true;
  try {
    await processRequests();
    for (const adapter of adapters) await scanAdapter(adapter);
  } finally {
    running = false;
  }
}

async function stop() {
  stopping = true;
  clearInterval(timer);
  while (running) await new Promise((resolve) => setTimeout(resolve, 50));
  for (const adapter of adapters) await adapter.close?.();
  services.gitScheduler.stop();
  process.exit(0);
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);

console.log("SharedBrain capture bridge started");
await cycle();
timer = setInterval(cycle, config.capturePollMs);
