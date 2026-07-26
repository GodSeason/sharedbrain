import crypto from "node:crypto";

function hash(value) {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(value))
    .digest("hex");
}

export class SandboxRewardStages {
  describe(events = []) {
    const transfers = events.map((event) => ({
      id: `testnet_${hash(event).slice(0, 24)}`,
      account_id: event.account_id,
      amount: event.amount,
      asset: "SBT-TEST",
      source_reward_event_id: event.id,
      signed: false,
      broadcast: false
    }));
    return {
      points: {
        status: "active",
        asset: "sandbox-points",
        transferable: false,
        monetary_value: 0
      },
      testnet: {
        status: "preview",
        network: "synthetic-testnet",
        transferable: true,
        monetary_value: 0,
        transactions: transfers
      },
      real_token: {
        status: "blocked",
        transferable: false,
        reason:
          "Real issuance, sale, conversion and liquidity are outside the synthetic sandbox."
      }
    };
  }

  broadcastRealToken() {
    throw new Error("Real token operations are blocked in the synthetic sandbox");
  }
}
