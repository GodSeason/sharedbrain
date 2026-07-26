import vm from "node:vm";

function frozenClone(value) {
  return Object.freeze(structuredClone(value));
}

export class DeterministicSandboxExecutor {
  constructor({ timeoutMs = 250 } = {}) {
    this.timeoutMs = timeoutMs;
    this.kind = "deterministic-vm";
  }

  execute(payload) {
    const context = vm.createContext(
      { payload: frozenClone(payload) },
      {
        codeGeneration: { strings: false, wasm: false },
        name: "sharedbrain-synthetic-worker"
      }
    );
    const script = new vm.Script(`({
      stage: payload.stage,
      objective: payload.objective,
      summary: payload.instructions[payload.stage],
      checks: payload.checks[payload.stage],
      context_pack_id: payload.context_pack_id,
      synthetic: true
    })`);
    return structuredClone(
      script.runInContext(context, { timeout: this.timeoutMs })
    );
  }

  probe() {
    const context = vm.createContext(
      {},
      {
        codeGeneration: { strings: false, wasm: false },
        name: "sharedbrain-synthetic-probe"
      }
    );
    return new vm.Script(`({
      process: typeof process,
      require: typeof require,
      fetch: typeof fetch,
      WebSocket: typeof WebSocket
    })`).runInContext(context, { timeout: this.timeoutMs });
  }
}
