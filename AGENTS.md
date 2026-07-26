# SharedBrain Agent Rules

1. Resolve and preserve the immutable `project_id` before reading or writing context.
2. Search the current project first. Search `shared/` only for reusable knowledge.
3. Never search another project unless the request explicitly names it and authorization is confirmed.
4. Cite files, commits, runs, tests, or external sources for factual claims.
5. Label important statements as `confirmed`, `inferred`, or `proposed`.
6. Never persist secrets, cookies, tokens, private keys, customer data, or model-private reasoning.
7. Persist visible prompts, visible responses, tool summaries, diffs, tests, usage, and outcomes.
8. Use branches and automated checks for code changes.
9. Destructive migrations, permissions, secrets, billing, payments, data deletion, and security controls require human approval.
10. Register meaningful progress and final outcomes in the project graph.

