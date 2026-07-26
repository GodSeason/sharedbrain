# SharedBrain 2.0 Synthetic Sandbox

## Purpose

The sandbox validates four capabilities without collecting real user data or
performing financial activity:

1. auditable shared memory;
2. context compilation with measured quality and token usage;
3. long-running refinement with human satisfaction checkpoints;
4. useful-work verification and non-transferable rewards.

It is a separate runtime, not a mode of the production gateway. Its
configuration never loads `.env.local`, and every writable path must remain
inside `.sharedbrain-sandbox/`.

## End-to-end flow

```mermaid
flowchart LR
  S["Synthetic sources"] --> D["Immutable data objects"]
  D --> M["Versioned memory units"]
  M --> C["Context pack compiler"]
  C --> G["Improvement campaign DAG"]
  G --> N["Simulated local, tenant and public nodes"]
  N --> V["Independent deterministic verification"]
  V --> R["Points ledger and testnet preview"]
  V --> H["Human satisfaction"]
```

The built-in software scenario creates chat, browser, document, finance and
telemetry sources. Data is organized into device, tenant and global layers.
Promotion creates a new immutable object and cannot move information back to a
more private layer.

The context compiler ranks facts, preferences, decisions, evidence and
summaries. It compares the compiled pack with the full-memory baseline and
expands the pack until its deterministic quality score is at least equal to the
baseline.

Every campaign creates architecture, implementation, QA, performance and review
nodes compatible with the existing graph model. Jobs execute in a restricted
JavaScript VM with no `process`, `require`, `fetch` or WebSocket globals. A
malicious synthetic node submits a false result; independent reproduction
rejects it and the job is retried on an honest node.

## Commands

```powershell
npm run sandbox:demo
npm run sandbox:serve
npm run sandbox:status
```

The API listens on `127.0.0.1:8790` by default.

## API

| Method | Path | Behavior |
| --- | --- | --- |
| `GET` | `/health` | Returns isolation flags and executor probe |
| `POST` | `/api/sandbox/demo` | Runs the complete deterministic demonstration |
| `POST` | `/api/sandbox/scenarios` | Generates a synthetic software scenario |
| `POST` | `/api/sandbox/responses` | Archives a completed synthetic response and automatically creates its campaign |
| `GET` | `/api/sandbox/catalog` | Returns device, tenant and global catalog layers |
| `POST` | `/api/sandbox/data-objects/:id/promote` | Creates an immutable promoted copy |
| `POST` | `/api/sandbox/context-packs` | Compiles and measures relevant memory |
| `POST` | `/api/sandbox/campaigns` | Creates a five-stage improvement campaign |
| `GET` | `/api/sandbox/campaigns/:id` | Returns full provenance and execution trace |
| `POST` | `/api/sandbox/campaigns/:id/run` | Distributes, executes, verifies and converges work |
| `POST` | `/api/sandbox/campaigns/:id/satisfaction` | Accepts, reopens or elevates criteria |
| `POST` | `/api/sandbox/nodes` | Registers a synthetic compute node |
| `GET` | `/api/sandbox/jobs` | Lists jobs, results and verifications |
| `POST` | `/api/sandbox/jobs/:id/execute` | Executes one queued synthetic job |
| `POST` | `/api/sandbox/results/:id/verify` | Independently verifies one result |
| `GET` | `/api/sandbox/rewards` | Returns accounts, immutable events and reward-stage status |

`POST /api/sandbox/responses` requires `synthetic: true`. Non-synthetic
response ingestion is rejected.

## Reward stages

- `sandbox-points`: active, non-transferable, and worth zero.
- `SBT-TEST`: deterministic unsigned testnet transaction previews.
- real token: blocked; the sandbox exposes no issuance, sale, conversion,
  custody or liquidity operation.

Points are created only for accepted reproducible work. Quality, novelty and
measured synthetic compute affect the amount. Rejected work receives nothing,
and settlement cannot exceed the campaign point budget.

## Verification

The automated suite covers:

- isolation from `.env.local` and corrupted production state;
- absence of host and network primitives in the executor;
- quality-preserving context compilation;
- immutable layered synthetic data;
- distribution across at least three node identities;
- malicious result rejection and honest retry;
- idempotent jobs, ingestion and rewards;
- campaign budget enforcement;
- automatic campaign creation after a completed response;
- Supabase RLS and immutable ledger declarations.

Production data capture, open participation, distributed execution on real
machines, token issuance and token sales remain explicitly outside this
sandbox.
