import fs from "node:fs/promises";
import path from "node:path";

function toWslPath(value) {
  if (process.platform !== "win32") return value;
  const match = String(value).match(/^([A-Za-z]):[\\/](.*)$/);
  if (!match) return String(value).replaceAll("\\", "/");
  return `/mnt/${match[1].toLowerCase()}/${match[2].replaceAll("\\", "/")}`;
}

export class VoiceTreeClient {
  constructor(config, fetchImpl = fetch) {
    this.config = config;
    this.fetch = fetchImpl;
    this.sequence = 0;
  }

  async #endpoint() {
    const projectRoot = this.config.voicetreeProjectPath;
    const metadataRoot = path.join(projectRoot, ".voicetree");
    const [token, port] = await Promise.all([
      fs.readFile(path.join(metadataRoot, "auth-token"), "utf8"),
      this.config.voicetreeDaemonUrl
        ? Promise.resolve("")
        : fs.readFile(path.join(metadataRoot, "rpc.port"), "utf8")
    ]);
    const url =
      this.config.voicetreeDaemonUrl ||
      `http://127.0.0.1:${String(port).trim()}`;
    return { url: url.replace(/\/$/, ""), token: token.trim() };
  }

  async call(method, params = {}) {
    let endpoint;
    try {
      endpoint = await this.#endpoint();
    } catch (error) {
      throw Object.assign(
        new Error(`VoiceTree daemon is offline: ${error.message}`),
        { code: "VOICETREE_OFFLINE", blocked: true }
      );
    }
    const response = await this.fetch(`${endpoint.url}/rpc`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${endpoint.token}`,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: ++this.sequence,
        method,
        params
      }),
      signal: AbortSignal.timeout(30000)
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.error) {
      const detail =
        payload.error?.data?.error ??
        payload.error?.message ??
        `VoiceTree HTTP ${response.status}`;
      throw new Error(detail);
    }
    return payload.result;
  }

  async health() {
    try {
      const endpoint = await this.#endpoint();
      const response = await this.fetch(`${endpoint.url}/health`, {
        signal: AbortSignal.timeout(2500)
      });
      return { configured: true, online: response.ok, url: endpoint.url };
    } catch (error) {
      return { configured: true, online: false, error: error.message };
    }
  }

  listAgents() {
    return this.call("list_agents");
  }

  async spawn({
    taskNodeId,
    agentCommand,
    spawnDirectory,
    headless = false,
    parentTerminalId,
    depthBudget = 0,
    envOverrides = {}
  }) {
    return this.call("spawnTerminalWithContextNode", {
      taskNodeId,
      agentCommand,
      headless,
      startUnpinned: false,
      ...(spawnDirectory
        ? { spawnDirectory: toWslPath(spawnDirectory) }
        : {}),
      ...(parentTerminalId ? { parentTerminalId } : {}),
      envOverrides: {
        DEPTH_BUDGET: String(Math.max(0, depthBudget)),
        ...envOverrides
      }
    });
  }

  metrics() {
    return this.call("metrics.getSessions");
  }

  async output(terminalId, nChars = 12000) {
    return this.call("read_terminal_output", {
      callerTerminalId: terminalId,
      terminalId,
      nChars
    });
  }
}
