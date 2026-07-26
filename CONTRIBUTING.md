# Contributing to SharedBrain

Thank you for helping build a persistent, auditable AI workspace.

SharedBrain is currently maintained by one founder. Community participation is open, while write access and maintainer roles are earned through reviewed contributions.

## Before you start

1. Read [README.md](README.md), [ROADMAP.md](ROADMAP.md), and [SECURITY.md](SECURITY.md).
2. Search existing issues and discussions before opening a duplicate.
3. For a large architectural change, open a proposal before writing the implementation.
4. Never attach real credentials, captured conversations, customer data, or private repository content to an issue or test fixture.

## Good first contributions

- WinUI accessibility, responsive layout, and internationalization;
- model-runtime detection and deterministic benchmarks;
- ContextPack quality metrics and evaluation fixtures;
- local-first storage, redaction, and consent UX;
- provider adapters that use explicit tool contracts;
- UniBrain graph layouts and audit views;
- documentation and reproducible examples.

## Development setup

Requirements:

- Node.js 22 or newer;
- .NET 8 SDK;
- Windows 10/11 for the WinUI desktop app.

Run the core checks:

```powershell
npm run check
npm test
```

Build the desktop app:

```powershell
dotnet build apps/desktop/SharedBrainDesktop/SharedBrainDesktop.csproj `
  -c Release `
  -p:Platform=x64
```

## Project rules

- Keep data scoped to the immutable `project_id`.
- Search the current project before reusable shared knowledge.
- Label important claims as `confirmed`, `inferred`, or `proposed`.
- Persist visible prompts, responses, tool summaries, diffs, tests, usage, and outcomes — never private model reasoning.
- Do not store secrets, tokens, cookies, private keys, or customer data.
- Production changes, permissions, billing, payments, deletion, and security controls require explicit human approval.
- New automatic behavior must be bounded, reversible, idempotent, and auditable.

## Pull requests

A focused pull request should include:

- the problem and why it matters;
- the chosen design and alternatives considered;
- user-facing impact;
- tests or reproducible validation;
- screenshots for visible desktop changes;
- privacy, security, or migration effects.

Keep unrelated changes separate. Do not commit generated state, model files, build output, private project vaults, or local environment files.

## Contributor access

The initial contributor ladder is:

1. **Community member** — issues, discussions, testing, and documentation.
2. **Contributor** — one or more accepted pull requests.
3. **Reviewer** — repeated high-quality contributions and reliable reviews.
4. **Maintainer** — sustained technical ownership, security judgment, and alignment with the project principles.

Maintainer access is granted deliberately; it is not automatic after a fixed number of commits.

## Licensing

By submitting a contribution, you agree that it may be distributed under Apache License 2.0. Do not submit code that you do not have the right to license.

Optional third-party integrations remain under their upstream licenses. The public SharedBrain repository does not include the VoiceTree BSL source tree.
