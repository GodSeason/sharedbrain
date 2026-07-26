# Architecture

```mermaid
flowchart LR
  U["Developer"] --> C["brain CLI / Desktop / UniBrain"]
  C --> G["SharedBrain Gateway"]
  G --> S["Supabase: Auth, RLS, Realtime, Queues, Vector"]
  G --> M["Markdown archive"]
  G --> L["LiteLLM"]
  S --> W["Durable workers"]
  W --> X["Codex App Server"]
  W --> D["Deployment adapters"]
  M --> Git["Private Git repositories"]
  Git --> V["Local aggregated vault"]
  V --> O["Obsidian"]
  V --> T["UniBrain"]
```

## Trust boundaries

- The gateway derives `project_id` from the authenticated route and membership.
- Model output never chooses its own project scope.
- Service-role credentials exist only in the gateway and workers.
- Local clients receive publishable credentials and project-scoped data.
- Git synchronization only includes repositories authorized for that user.

## Knowledge lifecycle

1. A visible turn is streamed and persisted.
2. A Markdown event file is written with provenance and usage.
3. Search indexes only the owning project collection.
4. The curator may propose a sanitized reusable knowledge item.
5. Promotion creates a new item in `shared/`; it never moves private source data.
