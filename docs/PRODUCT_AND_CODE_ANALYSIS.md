# SharedBrain product and code analysis

Date: 2026-07-26  
Immutable project id: `sharedbrain`

## Executive view

SharedBrain is no longer just a memory experiment. The current codebase is a Windows-first AI workspace made of six connected systems:

1. persistent and auditable memory;
2. quality-preserving context compilation;
3. a native chat with local/cloud model routing;
4. an IDE workspace with approval-gated tools;
5. long-running refinement campaigns;
6. useful-work scheduling, verification, and receipts.

The strongest product is the first four systems together. Compute and SBR are differentiated research directions, but they should not lead the public message until cloud coordination and verification are independently deployed.

## Confirmed implementation

### Context and memory

- `ContextEngine` selects relevant memory, compares compiled quality against a full-history baseline, and records token savings.
- `FileStore` provides idempotent local persistence.
- `MarkdownArchive` makes visible prompts, responses, decisions, tests, and outcomes human-readable.
- Search remains project-scoped by default.
- Redaction runs before persistence and context export.

### Chat and models

- `ChatService` supports Codex local, OpenAI-compatible cloud endpoints, and local-model endpoints.
- `LocalModelCatalog` detects hardware, recommends compatible models, installs through deterministic runners, and records benchmark metadata.
- `cloud-models.mjs` provides Qwen, GLM, DeepSeek, and custom OpenAI-compatible configurations.
- The MOE router is an application-level router. It chooses a model by intent, privacy, cost, latency, and fallback policy; it is not a newly trained mixture-of-experts model.
- BYOK records only protected secret references and provider metadata.

### IDE workspace

- The live RPC exposes file listing, safe reading, search, diff preview, patch proposal, patch application, and terminal spawn.
- Reads and searches are scoped to the activated workspace.
- Mutating tools remain behind explicit approval.
- Model output is treated as a proposal, not direct authority over the machine.

### Long-running work

- A visible completed response can create an `ImprovementCampaign`.
- `SolutionFactory` assigns architecture, implementation, UX, DevOps, QA, security, performance, and review roles according to the request.
- Campaigns have budgets, iteration limits, checkpoints, convergence, and human satisfaction decisions.
- Regressions can be rejected without replacing the previous accepted version.

### UniBrain and compute

- `SharedBrainVoiceTreeBridge` maps sources, sessions, requests, memory, ContextPacks, campaigns, jobs, nodes, verification, and receipts into one graph.
- The production UI uses a native UniBrain renderer.
- `ComputeScheduler` considers job class, CPU/GPU/RAM, battery, temperature, latency, trust, cost, and sensitivity.
- Nodes meet through tasks/jobs/blocks rather than direct peer connections.
- Fraudulent or irreproducible work can be rejected and receive no reward.

### Desktop and backend

- The WinUI app contains Home, Chat, Models, Workspace, Useful Work, UniBrain, Campaigns, Resources, SBR, Memory, Activity, and Settings.
- Dark mode is the default.
- Portuguese, English, Spanish, and Windows-language preference are available. Portuguese and English refresh the visible interface at runtime and persist across restarts; stored project content is never silently translated.
- The Supabase migrations define RLS, private storage, Realtime entities, and a locked economic layer, but no remote deployment is enabled by default.

## Automated evidence

The Node suite currently covers:

- project isolation and secret redaction;
- immutable archives and idempotent queues;
- authorized capture;
- DAG validation;
- ContextPack quality;
- Android/iOS execution limits;
- telemetry privacy;
- resource scheduling;
- local-model installation and memory errors;
- cloud MOE routing and fallback;
- IDE read/search/diff/approval boundaries;
- campaign verification and fraud rejection;
- locked SBR behavior.

The repository also has syntax checks and a WinUI Release x64 build path.

## User pains and product answers

| Pain | Emotional effect | SharedBrain answer |
| --- | --- | --- |
| Re-explaining a project in every chat | fatigue and lost momentum | persistent project memory + ContextPack |
| Long histories waste context | fear of losing important detail | relevance ranking + quality baseline |
| Work is split across models and terminals | fragmentation and lack of control | native chat + workspace + common audit |
| AI produces “almost right” work | distrust and correction cost | campaign critics, tests, verification |
| Agent work is opaque | anxiety about what changed | UniBrain graph + receipts + Markdown |
| Local models are hard to choose | technical exclusion | hardware-aware catalog and installer |
| Cloud models expose sensitive context | privacy concern | local-first route + redacted exports |
| Long tasks stop with the chat | unfinished work | bounded ImprovementCampaign |
| Compute participation is unclear | fear of hidden resource use | visible policies, limits, checkpoints |
| Rewards can encourage data harvesting | ethical and regulatory risk | rewards tied to accepted useful work, never data volume |

## Commercial position

The clearest category is:

> A persistent AI workspace that remembers, continues, and proves its work.

The best early users are:

- solo developers;
- founders building across many sessions;
- small software agencies;
- technical teams evaluating multiple AI models;
- privacy-conscious users who want local models without losing workflow quality.

The message should lead with continuity, control, and evidence. Mining, SBR, and distributed compute belong in the research/roadmap layer.

## Current strengths

- The architecture is more than a UI mock: core services and acceptance tests exist.
- Local-first and authorization boundaries are represented in code.
- Model choice is separated from the product workflow.
- The IDE does not grant direct model authority over mutations.
- UniBrain creates a visual language for otherwise invisible agent work.
- The codebase already contains deterministic test seams for models and compute.

## Current weaknesses and refinements

### High priority

1. Complete page-level internationalization.
2. Add a first-run workspace picker instead of implicit machine-specific paths.
3. Remove remaining legacy VoiceTree terminology from internal interfaces over time.
4. Produce signed, reproducible Windows releases.
5. Build public ContextPack benchmarks with non-private fixtures.
6. Run migration tests against an isolated Supabase project.

### Medium priority

1. Formalize plugin contracts for models, tools, and data sources.
2. Add performance tests for large UniBrain graphs.
3. Improve model benchmark calibration by quantization and context size.
4. Add public architectural decision records.
5. Add opt-in crash reporting that cannot carry content or file names.

### Later

1. Deploy a minimal cloud control plane.
2. Validate multi-node useful work outside synthetic fixtures.
3. Build mobile apps within OS background limits.
4. Run independent security and legal reviews before a public economic network.

## Open-source opportunity

Open source fits SharedBrain because trust is part of the product. Users should be able to inspect:

- what context is selected;
- what leaves the machine;
- what an agent can execute;
- how results are verified;
- why a reward was or was not issued.

The project should begin with open contribution and filtered maintainer access. That balances community learning with the security burden of a system that touches repositories, models, credentials, and terminals.
