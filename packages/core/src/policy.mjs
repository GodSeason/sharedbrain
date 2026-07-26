const CRITICAL_ACTIONS = new Set([
  "database.destructive_migration",
  "auth.change",
  "permissions.change",
  "secret.change",
  "billing.change",
  "payment.execute",
  "data.delete",
  "security.change"
]);

export class PolicyEngine {
  constructor(store) {
    this.store = store;
  }

  async assertExecutionAllowed({
    projectId,
    workflowId = null,
    agent,
    model = null,
    estimatedCostUsd = 0
  }) {
    const switches = await this.store.list(
      "kill_switches",
      (row) =>
        row.enabled &&
        (row.scope === "global" ||
          (row.scope === "project" && row.project_id === projectId) ||
          (row.scope === "workflow" &&
            row.project_id === projectId &&
            row.workflow_id === workflowId) ||
          (row.scope === "model" &&
            row.project_id === projectId &&
            row.model === model) ||
          (row.scope === "agent" &&
            row.project_id === projectId &&
            row.agent === agent))
    );
    if (switches.length) {
      throw Object.assign(new Error("Execution stopped by kill switch"), {
        status: 423,
        switches
      });
    }

    const project = await this.store.get("projects", projectId);
    if (!project) throw Object.assign(new Error("Project not found"), { status: 404 });
    const perRun = Number(project.budget_per_run_usd ?? 10);
    if (estimatedCostUsd > perRun) {
      throw Object.assign(new Error("Estimated run cost exceeds project limit"), {
        status: 402
      });
    }

    const today = new Date().toISOString().slice(0, 10);
    const usage = await this.store.list(
      "usage_events",
      (row) =>
        row.project_id === projectId &&
        row.day === today &&
        row.status === "settled"
    );
    const spent = usage.reduce((sum, row) => sum + Number(row.cost_usd ?? 0), 0);
    const perDay = Number(project.budget_per_day_usd ?? 50);
    if (spent + estimatedCostUsd > perDay) {
      throw Object.assign(new Error("Project daily budget exceeded"), {
        status: 402
      });
    }
  }

  async requireApproval({ projectId, action, requestedBy, payload }) {
    if (!CRITICAL_ACTIONS.has(action)) {
      return { required: false, approval: null };
    }
    const approval = await this.store.create(
      "approvals",
      {
        project_id: projectId,
        action,
        requested_by: requestedBy,
        payload,
        status: "pending"
      },
      "apr"
    );
    return { required: true, approval };
  }

  isCritical(action) {
    return CRITICAL_ACTIONS.has(action);
  }
}
