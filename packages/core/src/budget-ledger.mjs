import { createId, nowIso } from "./ids.mjs";

function dayUtc(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export class BudgetLedger {
  constructor(store, config, events) {
    this.store = store;
    this.config = config;
    this.events = events;
  }

  async summary(projectId = null, day = dayUtc()) {
    const usage = await this.store.list(
      "usage_events",
      (row) =>
        row.day === day &&
        row.status === "settled" &&
        (!projectId || row.project_id === projectId)
    );
    const reservations = await this.store.list(
      "budget_reservations",
      (row) =>
        row.day === day &&
        row.status === "reserved" &&
        (!projectId || row.project_id === projectId)
    );
    const project = projectId
      ? await this.store.get("projects", projectId)
      : null;
    return {
      day,
      project_id: projectId,
      spent_usd: usage.reduce(
        (sum, row) => sum + Number(row.cost_usd ?? 0),
        0
      ),
      reserved_usd: reservations.reduce(
        (sum, row) => sum + Number(row.amount_usd ?? 0),
        0
      ),
      events: usage.length,
      reservations: reservations.length,
      limit_usd: projectId
        ? Number(project?.budget_per_day_usd ?? 5)
        : Number(this.config.globalBudgetPerDayUsd)
    };
  }

  async workflowCost(workflowId) {
    const usage = await this.store.list(
      "usage_events",
      (row) => row.workflow_id === workflowId && row.status === "settled"
    );
    return usage.reduce((sum, row) => sum + Number(row.cost_usd ?? 0), 0);
  }

  async reserve({
    projectId,
    runId = null,
    workflowId = null,
    model,
    amountUsd,
    maxRunUsd
  }) {
    const amount = Number(amountUsd);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw Object.assign(new Error("A positive measurable cost reservation is required"), {
        status: 402
      });
    }
    const day = dayUtc();
    const operation = async (state) => {
      const project = state.projects.find((row) => row.id === projectId);
      if (!project) throw Object.assign(new Error("Project not found"), { status: 404 });
      const perRun = Math.min(
        Number(maxRunUsd ?? this.config.defaultAutomationRunBudgetUsd),
        Number(project.budget_per_run_usd ?? this.config.defaultAutomationRunBudgetUsd)
      );
      const workflowSpent = workflowId
        ? state.usage_events
            .filter(
              (row) =>
                row.workflow_id === workflowId && row.status === "settled"
            )
            .reduce((sum, row) => sum + Number(row.cost_usd ?? 0), 0)
        : 0;
      const workflowReserved = workflowId
        ? state.budget_reservations
            .filter(
              (row) =>
                row.workflow_id === workflowId && row.status === "reserved"
            )
            .reduce((sum, row) => sum + Number(row.amount_usd ?? 0), 0)
        : 0;
      if (workflowSpent + workflowReserved + amount > perRun) {
        throw Object.assign(new Error("Run reservation exceeds budget"), {
          status: 402
        });
      }
      const projectSpent = state.usage_events
        .filter(
          (row) =>
            row.day === day &&
            row.project_id === projectId &&
            row.status === "settled"
        )
        .reduce((sum, row) => sum + Number(row.cost_usd ?? 0), 0);
      const projectReserved = state.budget_reservations
        .filter(
          (row) =>
            row.day === day &&
            row.project_id === projectId &&
            row.status === "reserved"
        )
        .reduce((sum, row) => sum + Number(row.amount_usd ?? 0), 0);
      const globalSpent = state.usage_events
        .filter((row) => row.day === day && row.status === "settled")
        .reduce((sum, row) => sum + Number(row.cost_usd ?? 0), 0);
      const globalReserved = state.budget_reservations
        .filter((row) => row.day === day && row.status === "reserved")
        .reduce((sum, row) => sum + Number(row.amount_usd ?? 0), 0);
      const projectLimit = Number(project.budget_per_day_usd ?? 5);
      if (projectSpent + projectReserved + amount > projectLimit) {
        throw Object.assign(new Error("Project daily budget exceeded"), {
          status: 402
        });
      }
      if (
        globalSpent + globalReserved + amount >
        this.config.globalBudgetPerDayUsd
      ) {
        throw Object.assign(new Error("Global daily budget exceeded"), {
          status: 402
        });
      }
      const reservation = {
        id: createId("res"),
        project_id: projectId,
        run_id: runId,
        workflow_id: workflowId,
        model,
        day,
        amount_usd: amount,
        status: "reserved",
        created_at: nowIso(),
        updated_at: nowIso()
      };
      state.budget_reservations.push(reservation);
      return {
        reservation,
        project_ratio:
          (projectSpent + projectReserved + amount) / projectLimit,
        global_ratio:
          (globalSpent + globalReserved + amount) /
          this.config.globalBudgetPerDayUsd
      };
    };

    let result;
    try {
      if (typeof this.store.transaction === "function") {
        result = await this.store.transaction(operation);
      } else {
        result = await this.store.rpc("brain_reserve_budget", {
          p_project_id: projectId,
          p_run_id: runId,
          p_workflow_id: workflowId,
          p_model: model,
          p_amount_usd: amount,
          p_max_run_usd: Number(
            maxRunUsd ?? this.config.defaultAutomationRunBudgetUsd
          ),
          p_global_day_limit_usd: this.config.globalBudgetPerDayUsd
        });
      }
    } catch (error) {
      if (
        error.status === 402 ||
        /budget exceeded|exceeds budget/i.test(error.message)
      ) {
        await this.events.publish("budget.blocked", {
          project_id: projectId,
          workflow_id: workflowId,
          model,
          amount_usd: amount,
          reason: error.message
        });
      }
      throw error;
    }
    if (result.project_ratio >= 0.8 || result.global_ratio >= 0.8) {
      await this.events.publish("budget.warning", {
        project_id: projectId,
        ...result
      });
    }
    return result.reservation ?? result;
  }

  async settle(reservationId, usage) {
    const settleLocal = (state) => {
      const reservation = state.budget_reservations.find(
        (row) => row.id === reservationId
      );
      if (!reservation || reservation.status !== "reserved") {
        throw new Error("Budget reservation is not active");
      }
      const event = {
        id: createId("use"),
        project_id: reservation.project_id,
        run_id: reservation.run_id,
        workflow_id: reservation.workflow_id,
        reservation_id: reservation.id,
        provider: usage.provider,
        model: usage.model,
        upstream_model: usage.upstream_model ?? usage.model,
        day: reservation.day,
        input_tokens: Number(usage.input_tokens ?? 0),
        output_tokens: Number(usage.output_tokens ?? 0),
        cost_usd: Number(usage.cost_usd),
        status: "settled",
        created_at: nowIso(),
        updated_at: nowIso()
      };
      if (!Number.isFinite(event.cost_usd)) {
        throw new Error("Measured cost is required");
      }
      if (event.cost_usd > Number(reservation.amount_usd)) {
        throw new Error("Measured cost exceeds the reserved amount");
      }
      reservation.status = "settled";
      reservation.settled_at = nowIso();
      reservation.actual_cost_usd = event.cost_usd;
      reservation.updated_at = nowIso();
      state.usage_events.push(event);
      return event;
    };
    if (typeof this.store.transaction === "function") {
      return this.store.transaction(settleLocal);
    }
    return this.store.rpc("brain_settle_budget", {
      p_reservation_id: reservationId,
      p_usage: usage
    });
  }

  async release(reservationId, reason = "released") {
    const reservation = await this.store.get(
      "budget_reservations",
      reservationId
    );
    if (!reservation || reservation.status !== "reserved") return reservation;
    return this.store.update("budget_reservations", reservationId, {
      status: "released",
      release_reason: reason,
      released_at: nowIso()
    });
  }
}
