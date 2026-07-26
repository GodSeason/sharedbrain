# Security Policy

SharedBrain handles project context, model credentials, tool execution, and local files. Security and privacy regressions are treated as product defects.

## Supported versions

The project is currently a public alpha. Security fixes target the latest commit on the default branch. No older release line receives guaranteed support yet.

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting / Security Advisory flow for the repository.

Do not open a public issue containing:

- a working exploit;
- credentials, tokens, cookies, or private keys;
- private workspace content or captured conversations;
- a path that identifies a customer or private repository.

Include a minimal reproduction, affected component, impact, and suggested mitigation when possible.

## Security boundaries

- Workspace access requires explicit activation and an authorized root.
- Search and context compilation stay inside the active project by default.
- Environment files, credentials, keys, cookies, databases, dependencies, generated state, and private project vaults are excluded from public source and default indexing.
- Cloud providers are BYOK. Secret values must remain in OS-protected credential storage and must not be written to project state or logs.
- Model output cannot directly mutate production. Patch application, terminal execution, permissions, deletion, payments, and security controls require an approval boundary.
- Raw private memory remains local unless the user explicitly authorizes an export.
- Telemetry is limited to version, failures, performance, and health; it must not carry content, memory, or file names.
- SBR is a locked, non-transferable ledger in the current product.

## Public-release process

Public releases are generated from a clean snapshot without the private Git history. Before publishing:

1. run Gitleaks against the complete public commit;
2. run the Node test suite and syntax checks;
3. build the WinUI desktop app;
4. verify the package excludes local state and secrets;
5. verify third-party license boundaries.

## Known alpha limitations

- Installers are not code-signed yet.
- The Supabase control plane is prepared but not deployed by default.
- Mobile apps are experimental.
- Full interface translation is incomplete.
- Optional external integrations require separate license and security review.
