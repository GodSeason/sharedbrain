# Open-source readiness audit

Date: 2026-07-26  
Project: `sharedbrain`

## Decision

**Proposed public format:** an Apache-2.0 clean snapshot with a new root commit.

The existing local history must not be pushed.

## Evidence from the local repository

- The current branch had no GitHub remote configured at audit time.
- The local repository tracked 11,683 files.
- 7,691 tracked files were under `projects/`, including generated runs, tasks, and project memory.
- 3,807 tracked files were under `third_party/`, primarily a complete VoiceTree checkout.
- Gitleaks 8.30.1 found 10 secret-pattern findings in the existing history:
  - 6 Stripe-shaped tokens;
  - 4 generic API-key patterns.
- Findings were located in historical project runs/tasks, not in the intended public core. Secret values are intentionally omitted from this report.
- The root repository had no explicit open-source license before this preparation.
- VoiceTree is BSL 1.1 until its stated change date and cannot be relicensed as SharedBrain Apache-2.0 code.

## Required exclusions

The public commit must exclude:

- all existing Git history;
- `projects/`;
- `.sharedbrain*` state;
- `.env` files other than `.env.example`;
- databases, credentials, cookies, keys, and model files;
- `.obsidian` workspace state;
- `third_party/voicetree/`;
- compiled binaries, installers, `bin/`, `obj/`, `dist/`, and dependencies;
- generated dashboards and private portfolio notes.

## Licensing boundary

- SharedBrain-authored public core: Apache License 2.0.
- VoiceTree: not included; optional external BSL integration.
- Microsoft Windows App SDK / SDK packages: consumed through their package licenses.
- Model runtimes and model weights: downloaded separately and governed by their own licenses.
- Model-provider APIs: optional BYOK services under provider terms.

## Public-release gates

- [x] Apache-2.0 license and notice
- [x] security policy
- [x] contribution and governance documents
- [x] roadmap and alpha disclaimer
- [x] private project/state ignore rules
- [x] native UniBrain fallback without vendored VoiceTree
- [x] Gitleaks passes against the final clean snapshot
- [x] Node tests pass against the final snapshot (60/60)
- [x] syntax checks pass
- [x] WinUI Release x64 build passes (0 warnings, 0 errors)
- [x] clean public snapshot contains only 208 allowlisted files
- [x] GitHub account authenticated (`GodSeason`)
- [x] public repository created at `https://github.com/GodSeason/sharedbrain`
- [x] default branch `main` and public repository visibility verified

## Publication model

The public repository should start from a new root commit. The private local branch remains untouched as the internal historical record. This prevents accidental publication of secrets and private memory while retaining all local work.

After publication, all public development continues normally through branches and reviewed pull requests.
