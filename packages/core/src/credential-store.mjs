import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { nowIso } from "./ids.mjs";

function runPowerShell(script, input = "") {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", script],
      {
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true
      }
    );
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(stdout.trim());
      else reject(new Error(stderr.trim() || `PowerShell exited ${code}`));
    });
    child.stdin.end(input);
  });
}

const ENCRYPT_SCRIPT = `
Add-Type -AssemblyName System.Security
$plain = [Console]::In.ReadToEnd()
$bytes = [Text.Encoding]::UTF8.GetBytes($plain)
$protected = [System.Security.Cryptography.ProtectedData]::Protect(
  $bytes, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser
)
[Console]::Out.Write([Convert]::ToBase64String($protected))
`;

const DECRYPT_SCRIPT = `
Add-Type -AssemblyName System.Security
$encoded = [Console]::In.ReadToEnd()
$protected = [Convert]::FromBase64String($encoded)
$bytes = [System.Security.Cryptography.ProtectedData]::Unprotect(
  $protected, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser
)
[Console]::Out.Write([Text.Encoding]::UTF8.GetString($bytes))
`;

function safeProvider(provider) {
  const value = String(provider).toLowerCase();
  if (!/^[a-z0-9_-]+$/.test(value)) throw new Error("Invalid provider");
  return value;
}

export class CredentialStore {
  constructor(config, store) {
    this.config = config;
    this.store = store;
  }

  #path(provider) {
    return path.join(
      this.config.credentialsPath,
      `${safeProvider(provider)}.dpapi`
    );
  }

  async set(provider, secret, userId) {
    provider = safeProvider(provider);
    if (!secret || String(secret).length < 8) {
      throw new Error("Credential is too short");
    }
    if (process.platform !== "win32") {
      throw new Error(
        "Local credential storage requires Windows DPAPI; use Secret Manager in cloud mode"
      );
    }
    await fs.mkdir(this.config.credentialsPath, { recursive: true });
    const encrypted = await runPowerShell(ENCRYPT_SCRIPT, String(secret));
    await fs.writeFile(this.#path(provider), encrypted, {
      encoding: "utf8",
      mode: 0o600
    });
    const metadata = await this.store.upsert(
      "provider_credentials",
      (row) => row.provider === provider,
      {
        provider,
        storage: "windows-dpapi",
        configured: true,
        last_four: String(secret).slice(-4),
        updated_by: userId,
        updated_at: nowIso()
      },
      "cred"
    );
    return metadata;
  }

  async get(provider) {
    provider = safeProvider(provider);
    const envByProvider = {
      qwen: ["DASHSCOPE_API_KEY", "QWEN_API_KEY"],
      "zai-glm": ["ZAI_API_KEY", "ZAI_GLM_API_KEY"],
      deepseek: ["DEEPSEEK_API_KEY"],
      "openai-compatible-custom": ["CUSTOM_MODEL_API_KEY", "OPENAI_COMPATIBLE_API_KEY"]
    };
    for (const envName of envByProvider[provider] ?? []) {
      if (process.env[envName]) return process.env[envName];
    }
    if (provider === "deepseek" && process.env.DEEPSEEK_API_KEY) {
      return process.env.DEEPSEEK_API_KEY;
    }
    if (provider === "litellm" && this.config.liteLlmApiKey) {
      return this.config.liteLlmApiKey;
    }
    const encrypted = await fs.readFile(this.#path(provider), "utf8");
    return runPowerShell(DECRYPT_SCRIPT, encrypted);
  }

  async list() {
    return this.store.list("provider_credentials");
  }

  async remove(provider) {
    provider = safeProvider(provider);
    await fs.rm(this.#path(provider), { force: true });
    const rows = await this.store.remove(
      "provider_credentials",
      (row) => row.provider === provider
    );
    return rows[0] ?? { provider, configured: false };
  }
}
