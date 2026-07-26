# SharedBrain

**A persistent AI workspace that remembers the project, continues the work, and shows the evidence.**

SharedBrain is a Windows-first, local-first environment for AI-assisted work. It combines a native chat, project memory, context compilation, an IDE workspace, long-running refinement campaigns, model routing, and an auditable execution graph.

> **Project status:** public alpha / developer preview. The core is usable and covered by automated tests, but cloud coordination, mobile distribution, code signing, and the economic network are not production-ready.

SharedBrain is an open-source project incubated under **InfinitMoney**. The product, community, and any future economic layer are intentionally kept separate.

**Repository:** [github.com/GodSeason/sharedbrain](https://github.com/GodSeason/sharedbrain)

## The problem

AI work is still fragmented:

- every new chat starts by asking you to explain the project again;
- context windows fill with repeated history instead of relevant evidence;
- useful decisions disappear across models, tools, and sessions;
- “almost right” answers still require expensive human correction;
- agents can generate work, but it is difficult to prove what they read, changed, tested, or verified;
- local models, cloud models, terminals, repositories, and long-running jobs rarely share one auditable memory.

SharedBrain treats continuity as infrastructure instead of a prompt-writing trick.

## What SharedBrain does

| Capability | Current state |
| --- | --- |
| Native Windows chat | Implemented |
| Versioned Markdown memory | Implemented |
| `ContextPack` compilation and token-savings metrics | Implemented |
| Local models through Ollama-compatible runtimes | Implemented |
| Cloud models and application-level MOE routing | Implemented, BYOK |
| Workspace IDE: browse, read, search, preview diffs | Implemented |
| Patch and terminal approval gates | Implemented |
| Long-running `ImprovementCampaign` workflows | Implemented |
| UniBrain execution graph | Implemented with a native renderer |
| Compute scheduling and reproducible receipts | Implemented locally/synthetically |
| Supabase control-plane schema with RLS | Prepared, not deployed by default |
| Android/iOS execution foundations | Experimental |
| Transferable SBR token or financial network | **Not enabled** |

## Product flow

```mermaid
flowchart LR
    A["Authorized chat or workspace"] --> B["Context Engine"]
    B --> C["Relevant ContextPack"]
    C --> D["Local model, cloud model, or MOE router"]
    D --> E["Visible response"]
    E --> F["Versioned memory"]
    E --> G["ImprovementCampaign"]
    G --> H["Specialists and jobs"]
    H --> I["Tests and verification"]
    I --> J["WorkReceipt"]
    J --> K["Human acceptance"]
    K --> F
```

The raw workspace remains local by default. Cloud providers receive only the context selected for an authorized request, after exclusions and redaction.

## Main components

- **Context Engine** — deduplicates, summarizes, ranks, and compiles relevant project context.
- **Chat** — uses a local model, a configured cloud model, or the SharedBrain MOE router.
- **Workspace IDE** — exposes safe repository reading, search, diff preview, and approval-gated mutations.
- **Solution Factory** — turns completed responses into bounded campaigns with architecture, implementation, QA, security, performance, and review roles.
- **UniBrain** — visualizes the path from source and request to context, job, verification, receipt, and result.
- **Compute Scheduler** — respects CPU, GPU, RAM, battery, temperature, trust, cost, and sensitivity policies.
- **Audit and memory** — records visible prompts, visible responses, sources, diffs, tests, usage, and outcomes without persisting private model reasoning.

## What is not in the public repository

The public release is deliberately built from a clean snapshot. It excludes:

- local `.env` files, credentials, cookies, tokens, databases, and private keys;
- `.sharedbrain*` runtime state and generated memory;
- personal project vaults, captured conversations, runs, and tasks;
- installers and compiled binaries;
- the vendored VoiceTree source tree.

UniBrain uses SharedBrain's native renderer. VoiceTree is an optional, separately obtained development integration governed by its own Business Source License; see [the integration note](docs/third-party-voicetree.md).

## Quick start

### Requirements

- Windows 10/11 for the native desktop app;
- Node.js 22 or newer;
- .NET 8 SDK;
- PowerShell 7 or Windows PowerShell;
- optional: Ollama or another supported local model runtime.

### Verify the core

```powershell
Copy-Item .env.example .env.local
npm run check
npm test
```

### Build the Windows app

```powershell
dotnet build apps/desktop/SharedBrainDesktop/SharedBrainDesktop.csproj `
  -c Release `
  -p:Platform=x64
```

To build the portable package locally:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass `
  -File scripts/publish-desktop.ps1 `
  -SkipInstaller
```

The app starts in dark mode and supports Portuguese, English, Spanish, and the Windows language preference. Portuguese and English update the visible interface at runtime and persist across restarts; user-authored memory remains in its original language.

## Security and privacy defaults

- activation and workspace access require explicit consent;
- searches stay inside the selected project unless another scope is explicitly authorized;
- `.env*`, credentials, cookies, keys, databases, dependencies, and runtime state are excluded;
- secrets are stored through Windows-protected credential storage, never in project JSON;
- raw private memory remains local by default;
- production changes, permissions, payments, deletion, and security controls require human approval;
- SBR remains a non-transferable, locked ledger while technical and legal gates are unresolved.

Read [SECURITY.md](SECURITY.md) before connecting real repositories or cloud providers.

## Roadmap and contribution

The immediate priority is not “more agents.” It is a trustworthy public core:

1. reproducible onboarding and signed releases;
2. complete internationalization;
3. stronger ContextPack evaluation and benchmarks;
4. deployable cloud control plane with tested RLS;
5. contributor-friendly adapters for models, tools, and memory sources;
6. privacy-preserving distributed useful work only after the core is stable.

See [ROADMAP.md](ROADMAP.md), [CONTRIBUTING.md](CONTRIBUTING.md), and [GOVERNANCE.md](GOVERNANCE.md).

Good first contribution areas include:

- WinUI accessibility and internationalization;
- local model detection and benchmarking;
- deterministic ContextPack evaluation;
- repository adapters and safe tool contracts;
- UniBrain graph layouts;
- documentation, examples, and test fixtures.

## Português

O SharedBrain é um workspace persistente para IA: ele lembra o projeto, prepara apenas o contexto relevante, conecta modelos locais ou cloud, acompanha trabalhos longos e registra evidências do que foi feito.

O projeto está em alpha público. A prioridade é continuidade, privacidade e auditabilidade. Mineração, recompensas e SBR não são o produto principal e não estão habilitados como ativo transferível.

## License

The SharedBrain core is licensed under [Apache License 2.0](LICENSE).

Third-party projects and optional integrations remain under their respective licenses. The SharedBrain and UniBrain names and visual identity are not granted as trademarks by the Apache license.
