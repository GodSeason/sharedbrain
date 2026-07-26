#!/usr/bin/env node
import { loadSandboxConfig } from "../../packages/core/src/sandbox-config.mjs";
import { SandboxPlatform } from "../../packages/core/src/sandbox-platform.mjs";

const command = process.argv[2] ?? "help";
const config = loadSandboxConfig();
const platform = new SandboxPlatform(config);

if (command === "demo") {
  console.log(JSON.stringify(await platform.runDemo(), null, 2));
} else if (command === "status") {
  await platform.init();
  console.log(
    JSON.stringify(
      {
        profile: config.profile,
        synthetic_only: config.syntheticOnly,
        network_enabled: config.networkEnabled,
        sandbox_root: config.sandboxRoot,
        project: await platform.store.get(
          "projects",
          config.defaultProjectId
        ),
        catalog: await platform.catalog(),
        rewards: await platform.rewards(),
        executor_probe: platform.executor.probe()
      },
      null,
      2
    )
  );
} else {
  console.log(`SharedBrain sandbox commands:
  sandbox:serve   start the isolated HTTP API
  sandbox:demo    run the deterministic end-to-end demonstration
  sandbox:status  inspect isolated synthetic state
`);
}
