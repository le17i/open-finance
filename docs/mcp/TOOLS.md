# MCP tool catalog · Open Finance

Every MCP tool the Open Finance server exposes. The `staff` agent reads this catalog when drafting an ADR to decide whether a spec needs a **new** tool or an **extension** of an existing one. The `mcp` agent updates it in the same PR that adds or changes a tool.

Rules for the whole catalog:
- Prefer extending an existing tool (new optional parameter, new filter, richer output) over adding a near-duplicate. Add a new tool when the intent, the permission scope or the side effects differ.
- Keep the catalog small and task-shaped: tools map to user goals ("list upcoming bills"), not to tables or CRUD endpoints.
- Read and write tools are always separate tools.

| Tool | Feature | Scope | Side effects | Purpose (one line) | Input (key params) | Output | Annotations | ADR |
|---|---|---|---|---|---|---|---|---|
| `workspaces_get_context` | workspaces | read (`workspace:read`, every role) | none | Which workspace am I in, what is my role and what may I do | none (the caller's `Ctx` decides) | `workspaceId`, `memberId`, `workspaceName`, `role`, `permissions`; no email or user name | readOnly, idempotent, not destructive, closed world | ADR-0001 |

Columns:
- **Scope:** `read` or `write` (the token scope required).
- **Side effects:** `none`, `creates`, `updates`, `deletes`, `sends` (email, notification).
- **Annotations:** MCP tool annotations set on the tool: `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`.
- **ADR:** the ADR that introduced or last changed the tool.
