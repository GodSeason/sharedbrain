function clamp(value, minimum = 0, maximum = 1) {
  return Math.max(minimum, Math.min(maximum, Number(value)));
}

function resourceLimit(value, fallback, minimum = 1) {
  const number = Number(value ?? fallback);
  return Number.isFinite(number) && number >= minimum ? number : Number(fallback);
}

function effectiveResources(node) {
  const cpu = Math.max(1, Number(node.cpu_cores ?? 1));
  const gpu = Math.max(0, Number(node.gpu_units ?? 0));
  const ram = Math.max(1, Number(node.ram_gb ?? 1));
  return {
    cpu_cores: Math.max(1, Math.min(cpu, resourceLimit(node.max_cpu_cores, cpu))),
    gpu_units: Math.max(0, Math.min(gpu, resourceLimit(node.max_gpu_units, gpu, 0))),
    ram_gb: Math.max(1, Math.min(ram, resourceLimit(node.max_ram_gb, ram)))
  };
}

function supportsJob(node, job) {
  const jobClass = job.job_class ?? "cpu";
  const capabilities = new Set(node.capabilities ?? []);
  const resources = effectiveResources(node);
  if (jobClass === "gpu" && resources.gpu_units < 1) return false;
  if (jobClass === "mobile" && !["android", "ios"].includes(node.platform)) {
    return false;
  }
  if (resources.cpu_cores < Number(job.required_cpu_cores ?? 1)) return false;
  if (resources.gpu_units < Number(job.required_gpu_units ?? 0)) return false;
  if (resources.ram_gb < Number(job.required_ram_gb ?? 1)) return false;
  if (jobClass === "specialist" && capabilities.size) {
    return capabilities.has(job.specialty) || capabilities.has("specialist");
  }
  return true;
}

function respectsMobilePolicy(node, job) {
  if (node.platform === "android") {
    return (
      node.foreground_service === true &&
      node.notification_visible === true &&
      node.processing_enabled !== false
    );
  }
  if (node.platform === "ios") {
    return (
      node.app_open === true ||
      (node.background_window_active === true && job.background_eligible === true)
    );
  }
  return true;
}

function respectsResourcePolicy(node) {
  const mode = node.resource_mode ?? "balanced";
  const battery = Number(node.battery_percent ?? 100);
  const temperature = Number(node.temperature_c ?? 40);
  if (node.on_battery === true && mode === "silent" && battery < 60) return false;
  if (battery < Number(node.minimum_battery_percent ?? 20)) return false;
  if (temperature > Number(node.maximum_temperature_c ?? 85)) return false;
  return node.processing_enabled !== false;
}

export class ComputeScheduler {
  score(node, job) {
    if (
      node.status !== "online" ||
      !supportsJob(node, job) ||
      !respectsMobilePolicy(node, job) ||
      !respectsResourcePolicy(node)
    ) {
      return Number.NEGATIVE_INFINITY;
    }
    const sensitivity = job.sensitivity ?? "private";
    if (
      sensitivity === "private" &&
      !["local", "tenant"].includes(node.class) &&
      node.private_work_allowed !== true
    ) {
      return Number.NEGATIVE_INFINITY;
    }
    const resources = effectiveResources(node);
    const capacity =
      Math.log2(resources.cpu_cores) * 8 +
      resources.gpu_units * (job.job_class === "gpu" ? 20 : 5) +
      Math.log2(resources.ram_gb) * 4;
    const trust = clamp(node.trust_score ?? 0.5) * 30;
    const loadPenalty = clamp(node.load ?? 0) * 35;
    const latencyPenalty = Math.min(20, Number(node.latency_ms ?? 0) / 20);
    const costPenalty = Math.min(20, Number(node.cost_per_hour ?? 0) * 4);
    const thermalPenalty = Math.max(0, Number(node.temperature_c ?? 40) - 65);
    const batteryPenalty =
      node.on_battery === true
        ? Math.max(0, 60 - Number(node.battery_percent ?? 100)) / 3
        : 0;
    return Number(
      (
        capacity +
        trust -
        loadPenalty -
        latencyPenalty -
        costPenalty -
        thermalPenalty -
        batteryPenalty
      ).toFixed(4)
    );
  }

  select(nodes, job, { exclude = [] } = {}) {
    const excluded = new Set(exclude);
    const ranked = nodes
      .filter((node) => !excluded.has(node.id))
      .map((node) => ({ node, score: this.score(node, job) }))
      .filter((entry) => Number.isFinite(entry.score))
      .sort(
        (a, b) =>
          b.score - a.score ||
          String(a.node.id).localeCompare(String(b.node.id))
      );
    return ranked[0] ?? null;
  }

  rank(nodes, job) {
    return nodes
      .map((node) => ({ node, score: this.score(node, job) }))
      .filter((entry) => Number.isFinite(entry.score))
      .sort((a, b) => b.score - a.score);
  }
}
