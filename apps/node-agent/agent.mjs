#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import readline from "node:readline/promises";
import { CredentialStore } from "../../packages/core/src/credential-store.mjs";
import { FileStore } from "../../packages/core/src/file-store.mjs";

function argument(name, fallback = "") {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] ?? fallback : fallback;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const nodeRoot = path.resolve(
  argument(
    "state",
    path.join(
      process.env.LOCALAPPDATA ?? os.homedir(),
      "SharedBrainNode"
    )
  )
);

const config = {
  statePath: path.join(nodeRoot, "state.json"),
  credentialsPath: path.join(nodeRoot, "credentials")
};
const store = new FileStore(config);
const credentials = new CredentialStore(config, store);
await store.init();

let identity = (
  await store.list("live_profiles", (row) => row.id === "node_identity")
)[0];
let core = argument("core", identity?.core ?? "").replace(/\/$/, "");
let pairingCode = argument("pairing");
let workspaceInput = argument("workspace", identity?.workspace ?? "");
let nodeName = argument("name", identity?.name ?? os.hostname());

if (!identity && (!core || !pairingCode || !workspaceInput)) {
  if (!process.stdin.isTTY) {
    throw new Error(
      "First connection requires --core, --pairing and --workspace"
    );
  }
  const prompt = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });
  try {
    console.log("");
    console.log("Conectar este computador ao SharedBrain");
    console.log("---------------------------------------");
    console.log("Use os dados mostrados na tela Rede do computador núcleo.");
    console.log("");
    core ||= (await prompt.question(
      "Endereço do núcleo (ex.: http://192.168.1.20:8792): "
    )).trim().replace(/\/$/, "");
    pairingCode ||= (await prompt.question(
      "Código de uso único: "
    )).trim();
    workspaceInput ||= (await prompt.question(
      "Pasta autorizada neste computador (ex.: C:\\Projetos\\MeuProjeto): "
    )).trim();
    const chosenName = (await prompt.question(
      `Nome deste computador [${nodeName}]: `
    )).trim();
    if (chosenName) nodeName = chosenName;
  } finally {
    prompt.close();
  }
}

if (!/^https?:\/\/[^/]+(?::\d+)?$/i.test(core)) {
  throw new Error("Use o endereço exibido pelo núcleo, como http://IP:8792");
}
if (!identity && !/^\d{6}$/.test(pairingCode)) {
  throw new Error("O código de uso único deve ter 6 dígitos");
}
if (!workspaceInput) {
  throw new Error("Informe uma pasta autorizada para este computador");
}
const workspace = path.resolve(workspaceInput);
const workspaceInfo = await fs.stat(workspace).catch(() => null);
if (!workspaceInfo?.isDirectory()) {
  throw new Error(`A pasta autorizada não existe: ${workspace}`);
}

const machine = {
  name: nodeName,
  fingerprint: crypto
    .createHash("sha256")
    .update(`${os.hostname()}:${os.platform()}:${os.arch()}:${os.totalmem()}`)
    .digest("hex"),
  cpu_cores: os.cpus().length,
  gpu_units: 0,
  ram_gb: Math.max(1, Math.round(os.totalmem() / 1024 ** 3)),
  platform: os.platform(),
  architecture: os.arch()
};

let token;
if (!identity) {
  const response = await fetch(`${core}/api/live/nodes/enroll`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...machine, pairing_code: pairingCode })
  });
  if (!response.ok) throw new Error(await response.text());
  const enrollment = await response.json();
  token = enrollment.node_token;
  await credentials.set("sharedbrain-node-token", token, "node-agent");
  identity = await store.create("live_profiles", {
    id: "node_identity",
    project_id: "sharedbrain",
    node_id: enrollment.node.id,
    core,
    workspace,
    name: nodeName,
    active: true
  }, "live");
} else {
  token = await credentials.get("sharedbrain-node-token");
}

async function authorizedFetch(url, options = {}) {
  return fetch(url, {
    ...options,
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      ...(options.headers ?? {})
    }
  });
}

async function execute(job) {
  if (job.stage === "capability_probe") {
    return {
      cpu_cores: machine.cpu_cores,
      ram_gb: machine.ram_gb,
      platform: machine.platform,
      architecture: machine.architecture,
      agent_version: "1.0.0"
    };
  }
  if (job.stage === "workspace_inventory") {
    const entries = await fs.readdir(workspace, { withFileTypes: true });
    const safeNames = entries
      .filter((entry) => !entry.name.startsWith(".") && entry.name !== "node_modules")
      .map((entry) => `${entry.isDirectory() ? "d" : "f"}:${entry.name}`)
      .sort();
    return {
      file_count: safeNames.length,
      digest: crypto.createHash("sha256").update(safeNames.join("\n")).digest("hex")
    };
  }
  throw new Error(`Unsupported job: ${job.stage}`);
}

console.log("");
console.log(`SharedBrain conectado como ${identity.node_id}`);
console.log(`Núcleo: ${core}`);
console.log(`Pasta autorizada: ${workspace}`);
console.log("Este computador já aparece como um ponto na rede.");
console.log("Mantenha esta janela aberta. Pressione Ctrl+C para desconectar.");
while (true) {
  const heartbeat = await authorizedFetch(
    `${core}/api/live/nodes/${encodeURIComponent(identity.node_id)}/heartbeat`,
    { method: "POST", body: JSON.stringify({ load: 0 }) }
  );
  if (!heartbeat.ok) throw new Error(await heartbeat.text());

  const jobsResponse = await authorizedFetch(
    `${core}/api/live/nodes/${encodeURIComponent(identity.node_id)}/jobs`
  );
  if (!jobsResponse.ok) throw new Error(await jobsResponse.text());
  const { jobs } = await jobsResponse.json();
  for (const job of jobs) {
    const output = await execute(job);
    const result = await authorizedFetch(
      `${core}/api/live/nodes/${encodeURIComponent(identity.node_id)}/jobs/${encodeURIComponent(job.id)}/result`,
      { method: "POST", body: JSON.stringify({ output }) }
    );
    if (!result.ok) throw new Error(await result.text());
  }
  await sleep(5000);
}
