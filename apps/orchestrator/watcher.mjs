import { loadConfig } from "../../packages/core/src/config.mjs";
import { createServices } from "../../packages/core/src/services.mjs";

const config = loadConfig();
const services = createServices(config);
await services.store.init();
const watcher = services.createWatcher();
await watcher.start();
await services.dashboard.write();

console.log(
  `SharedBrain watcher active for ${[...config.automationPilotProjects].join(", ")}`
);

function stop() {
  watcher.stop();
  services.gitScheduler.stop();
  process.exit(0);
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
