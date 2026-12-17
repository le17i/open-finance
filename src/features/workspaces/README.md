# Workspaces

| | |
|---|---|
| Spec | SPEC-001 (auth and workspaces) |
| ADRs | [ADR-0001](../../../docs/adr/0001-auth-and-workspaces.md) |
| Owner | @ |
| Status | In development |

## What it does

A workspace is the tenant that owns all data; members belong to it with a role.
The feature has the permission rules, the Zod contracts, the queries and the services. Actions arrive in later PRs of the same phase plan.

## Overview diagram

```mermaid
flowchart LR
  Role[member role] --> Can["can(role, permission)"]
  Can --> Req["requirePermission(role, permission)"]
  Req -->|allowed| Ok["ok(null)"]
  Req -->|denied| Forbidden["err('forbidden')"]
```

## Structure

```
src/features/workspaces/
├── README.md
├── index.ts     # public door: rules, schemas, services and types
├── schemas.ts   # Zod contracts
├── queries.ts   # Drizzle only: create_workspace call, membership and context reads
├── mcp.ts       # PUBLIC to the MCP registry only: tool definitions
├── mcp/         # tool handlers
├── service.ts   # createWorkspace, getMembership, getCtx, getWorkspaceContext
└── rules.ts     # permission map and pure rules
```

## Dependencies

| Level | Depends on (public doors) | Used by | Events emitted | Events handled |
|---|---|---|---|---|
| L0 | none | every feature | none | none |

## Public API

| Export | Description |
|---|---|
| `can(role, permission)` | True when the role holds the permission; unknown roles hold nothing |
| `requirePermission(role, permission)` | `ok(null)` or a `forbidden` error |
| `defaultWorkspaceName(displayName?)` | `"<name>'s workspace"` or `"My workspace"`, at most 80 characters |
| `roleSchema`, `permissionSchema` | `owner / admin / viewer` and the ten permission names |
| `createWorkspaceSchema` | `{ name }`, trimmed, 1 to 80 characters, strict |
| `createWorkspace(session, input)` | `Result<{ workspaceId, created }>`; idempotent; errors `invalid_input`, `workspace_creation_failed` |
| `getMembership(session)` | `{ id, workspaceId, role }` of the oldest membership, or `null` |
| `getCtx(session)` | `Result<Ctx>`: the session plus the membership read from the database on every call (BR-5); keys like `workspaceId` or `role` on the input are overwritten; error `no_membership` |
| `getWorkspaceContext(ctx)` | `WorkspaceContext` for the caller; permissions come from the role; scoped to `ctx` ids |
| `Session`, `Ctx` | `Session = { userId, displayName?, db }` (`db` runs a transaction under RLS via `withUserDb`); `Ctx = Session & { workspaceId, memberId, role }` |
| `workspaceContextSchema` | `workspaceId`, `workspaceName`, `memberId`, `role`, `permissions[]` |

## Permissions (BR-4)

| Permission | owner | admin | viewer |
|---|---|---|---|
| `workspace:read`, `members:read`, `family_data:read`, `own_data:write` | yes | yes | yes |
| `family_data:write`, `members:manage` (not owners) | yes | yes | no |
| `workspace:manage`, `owners:grant`, `billing:manage`, `workspace:delete` | yes | no | no |

Permissions come from the role value only, never from user metadata (BR-7).

## Glossary (BR-8)

- **User:** the person.
- **Workspace:** the tenant.
- **Member:** a user inside a workspace.
- **Role:** what a member can do.

## Observability

| Signal | Name | Where to see it |
|---|---|---|
| Span | `workspaces.create_workspace`, `auth.get_ctx` | traces |
| Log | `workspaces.workspace.created`, `.reused`, `.failed`; `auth.ctx.rejected` | structured logs |
| Metric | `workspaces_created_total`, `workspace_create_total{outcome}`, `workspace_create_duration_ms`, `auth_ctx_rejected_total{code,channel}` | dashboard |
| Alert | workspace creation failures | runbook: `create_workspace` errors in Postgres logs |

Dashboard: Auth and workspaces, see [docs/observability/workspaces.md](../../../docs/observability/workspaces.md).

`Session` carries an optional `clientId` (set for MCP sessions) so signals can tell the web and MCP channels apart. The workspace name and display name are never captured.

## How to test

```bash
pnpm test:unit src/features/workspaces
```

## MCP

One tool, `workspaces_get_context` (read, permission `workspace:read`, so every role can call it). It takes no input: unknown keys such as `workspaceId`, `role` or `memberId` are stripped, and the result always comes from the caller's `Ctx`. It returns `workspaceId`, `memberId`, `workspaceName`, `role` and `permissions`, with no email or user name. The workspace name is user-provided text; the description tells the model to treat it as data.

```mermaid
sequenceDiagram
  participant L as LLM client
  participant M as /api/mcp
  participant H as get-context handler
  participant S as getWorkspaceContext
  L->>M: tools/call workspaces_get_context (Bearer token)
  M->>M: authenticate, no_membership, workspace:read
  M->>H: handler(ctx, {})
  H->>S: getWorkspaceContext(ctx)
  S-->>L: ids, name, role, permissions
```

Connecting a client: add the server URL `<site>/api/mcp`; the client runs the OAuth flow and the user approves it on `/oauth/consent`.

## Decisions and known limitations

- Creating a workspace needs only a valid session, so it is not a role permission.
- Services never take a workspace or user id from input; they use `session` and `ctx`.
- `getSession` (`src/server/auth`) verifies the user; `getCtx` adds the membership. A user with no workspace is a valid session with `no_membership` from `getCtx`.
- `getSession({ bearerToken })` serves MCP: only OAuth client tokens (with a `client_id` claim) are accepted, and `/api/mcp` composes it with `getCtx` and `requirePermission` (`src/server/mcp` is generic and imports no feature). The discovery document is `/api/mcp/oauth-protected-resource`.
- OAuth client tokens (JWT `client_id` claim) cannot use the Data API or RPC for these tables: restrictive RLS policies, `create_workspace` (`42501`) and `is_member`/`has_role` refuse them in the database (`is_oauth_client()`). MCP reads go through the server (`withUserDb`), which is unaffected.
- Actions arrive in later PRs.

## Changelog

| Date | Change | PR |
|---|---|---|
| 2026-12-14 | Permissions, schemas and public door | |
| 2026-12-14 | Queries and services | |
| 2026-12-14 | `getCtx` | |
| 2026-12-16 | Create and context signals | |
