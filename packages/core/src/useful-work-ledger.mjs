import crypto from "node:crypto";
import { nowIso } from "./ids.mjs";

const MAX_SUPPLY = 21_000_000;
const INITIAL_SUBSIDY = 50;
const HALVING_INTERVAL = 210_000;

function hash(value) {
  return crypto
    .createHash("sha256")
    .update(typeof value === "string" ? value : JSON.stringify(value))
    .digest("hex");
}

function stableId(prefix, value) {
  return `${prefix}_${hash(value).slice(0, 32)}`;
}

function subsidyForHeight(height) {
  const halvings = Math.floor(Number(height) / HALVING_INTERVAL);
  return halvings >= 64 ? 0 : INITIAL_SUBSIDY / 2 ** halvings;
}

export class UsefulWorkLedger {
  constructor({ config, store, events }) {
    this.config = config;
    this.store = store;
    this.events = events;
  }

  describe() {
    return {
      asset: "SBR",
      status: "production-ledger-locked",
      transferable: false,
      monetary_value: 0,
      product_mode: "production-desktop",
      economic_mode: "production-ledger-locked",
      max_supply: MAX_SUPPLY,
      initial_subsidy: INITIAL_SUBSIDY,
      halving_interval: HALVING_INTERVAL,
      target_block_seconds: 600,
      distribution: {
        useful_workers: 0.85,
        validators: 0.1,
        ordering_pow: 0.05
      },
      real_token: {
        status: "blocked",
        reason:
          "Transferências permanecem bloqueadas até concluir auditoria técnica e validação jurídica e regulatória."
      }
    };
  }

  async #account(projectId, ownerType, ownerId) {
    const id = stableId("rac", `${projectId}:${ownerType}:${ownerId}:SBR`);
    return (
      (await this.store.get("reward_accounts", id)) ??
      this.store.create(
        "reward_accounts",
        {
          id,
          project_id: projectId,
          owner_type: ownerType,
          owner_id: ownerId,
          node_id: ownerType === "node" ? ownerId : null,
          asset: "SBR",
          balance: 0,
          transferable: false,
          monetary_value: 0,
          synthetic: false,
          production_ledger_locked: true,
          simulation: false
        },
        "rac"
      )
    );
  }

  async #credit({ projectId, campaignId, blockId, ownerType, ownerId, amount, role }) {
    if (amount <= 0) return null;
    const allocationId = stableId(
      "ral",
      `${blockId}:${ownerType}:${ownerId}:${role}:${amount}`
    );
    const existing = await this.store.get("reward_allocations", allocationId);
    if (existing) return existing;
    const account = await this.#account(projectId, ownerType, ownerId);
    const allocation = await this.store.create(
      "reward_allocations",
      {
        id: allocationId,
        project_id: projectId,
        campaign_id: campaignId,
        block_id: blockId,
        account_id: account.id,
        owner_type: ownerType,
        owner_id: ownerId,
        amount,
        asset: "SBR",
        role,
        transferable: false,
        production_ledger_locked: true,
        simulation: false,
        immutable: true
      },
      "ral"
    );
    await this.store.update("reward_accounts", account.id, {
      balance: Number(account.balance ?? 0) + amount
    });
    await this.store.create(
      "reward_events",
      {
        id: stableId("rew", allocation.id),
        project_id: projectId,
        campaign_id: campaignId,
        account_id: account.id,
        node_id: ownerType === "node" ? ownerId : null,
        allocation_id: allocation.id,
        asset: "SBR",
        amount,
        status: "settled-production-ledger-locked",
        transferable: false,
        production_ledger_locked: true,
        simulation: false,
        immutable: true
      },
      "rew"
    );
    return allocation;
  }

  async sealCampaign({
    projectId = this.config.defaultProjectId,
    campaignId,
    producerId,
    receipts
  }) {
    const accepted = receipts.filter((receipt) => receipt.status === "accepted");
    if (!accepted.length) {
      return {
        block: null,
        allocations: [],
        reason: "Block without accepted useful work receives no subsidy"
      };
    }
    const existing = (
      await this.store.list(
        "reward_blocks",
        (row) => row.campaign_id === campaignId
      )
    )[0];
    if (existing) {
      return {
        block: existing,
        allocations: await this.store.list(
          "reward_allocations",
          (row) => row.block_id === existing.id
        )
      };
    }
    const blocks = await this.store.list("reward_blocks");
    const height = blocks.length;
    const issued = blocks.reduce(
      (sum, row) => sum + Number(row.subsidy ?? 0),
      0
    );
    const scheduled = subsidyForHeight(height);
    const subsidy = Math.max(0, Math.min(scheduled, MAX_SUPPLY - issued));
    const previousHash =
      [...blocks].sort((a, b) => b.height - a.height)[0]?.block_hash ??
      "0".repeat(64);
    const receiptIds = accepted.map((receipt) => receipt.id).sort();
    const blockId = stableId(
      "rbl",
      `${height}:${campaignId}:${previousHash}:${receiptIds.join(",")}`
    );
    const blockHash = hash({
      height,
      campaignId,
      previousHash,
      receiptIds,
      subsidy
    });
    const block = await this.store.create(
      "reward_blocks",
      {
        id: blockId,
        project_id: projectId,
        campaign_id: campaignId,
        height,
        previous_hash: previousHash,
        block_hash: blockHash,
        receipt_ids: receiptIds,
        useful_work_count: accepted.length,
        subsidy,
        asset: "SBR",
        target_seconds: 600,
        ordering_pow: "light-production-ordering",
        transferable: false,
        production_ledger_locked: true,
        simulation: false,
        immutable: true,
        sealed_at: nowIso()
      },
      "rbl"
    );
    const allocations = [];
    const workerPool = subsidy * 0.85;
    const validatorPool = subsidy * 0.1;
    const producerPool = subsidy * 0.05;
    const workerWeight = accepted.reduce(
      (sum, receipt) => sum + Number(receipt.useful_score ?? 1),
      0
    );
    for (const receipt of accepted) {
      const amount =
        workerWeight > 0
          ? workerPool * (Number(receipt.useful_score ?? 1) / workerWeight)
          : 0;
      allocations.push(
        await this.#credit({
          projectId,
          campaignId,
          blockId: block.id,
          ownerType: "node",
          ownerId: receipt.node_id,
          amount: Number(amount.toFixed(8)),
          role: "useful-worker"
        })
      );
    }
    const validators = [
      ...new Set(
        accepted.flatMap((receipt) => receipt.verifier_node_ids ?? [])
      )
    ];
    for (const validatorId of validators) {
      allocations.push(
        await this.#credit({
          projectId,
          campaignId,
          blockId: block.id,
          ownerType: "validator",
          ownerId: validatorId,
          amount: Number((validatorPool / validators.length).toFixed(8)),
          role: "validator"
        })
      );
    }
    allocations.push(
      await this.#credit({
        projectId,
        campaignId,
        blockId: block.id,
        ownerType: "producer",
        ownerId: producerId,
        amount: Number(producerPool.toFixed(8)),
        role: "ordering-pow"
      })
    );
    await this.events.publish("live.reward_block_sealed", {
      project_id: projectId,
      campaign_id: campaignId,
      block_id: block.id,
      height,
      subsidy,
      useful_work_count: accepted.length
    });
    return { block, allocations: allocations.filter(Boolean) };
  }

  async snapshot(projectId = this.config.defaultProjectId) {
    const [blocks, allocations, accounts] = await Promise.all([
      this.store.list("reward_blocks", (row) => row.project_id === projectId),
      this.store.list("reward_allocations", (row) => row.project_id === projectId),
      this.store.list("reward_accounts", (row) => row.project_id === projectId)
    ]);
    return {
      policy: this.describe(),
      blocks,
      allocations,
      accounts,
      issued_supply: blocks.reduce(
        (sum, row) => sum + Number(row.subsidy ?? 0),
        0
      )
    };
  }

  transfer() {
    throw new Error("SBR transfers are blocked until regulatory gates are complete");
  }
}
