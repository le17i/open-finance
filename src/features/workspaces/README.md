# Workspaces

| | |
|---|---|
| Spec | SPEC-001 (auth and workspaces), SPEC-002 (default currency) |
| ADRs | [ADR-0001](../../../docs/adr/0001-auth-and-workspaces.md), [ADR-0003](../../../docs/adr/0003-onboarding-default-currency-and-locale.md) |
| Owner | @ |
| Status | In development |

## What it does

A workspace is the tenant that owns all data; members belong to it with a role.
Every workspace has a default currency (one of the seven in `src/lib/money`, `BRL` when none is chosen). It is a setting, not a unit of money: changing it never converts or rewrites amounts (ADR-0003).
The feature has the permission rules, the Zod contracts, the queries, the services and the `updateDefaultCurrencyAction` Server Action.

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
├── index.ts     # public door: rules, schemas, services, the action and types
├── actions.ts   # updateDefaultCurrencyAction (Server Action)
├── schemas.ts   # Zod contracts
├── queries.ts   # Drizzle only: create_workspace call, membership and context reads
├── mcp.ts       # PUBLIC to the MCP registry only: tool definitions
├── mcp/         # tool handlers
├── service.ts   # createWorkspace, getMembership, getCtx, getWorkspaceContext, getWorkspaceSettings, updateDefaultCurrency
└── rules.ts     # permission map and pure rules
```

## Dependencies

| Level | Depends on (public doors) | Used by | Events emitted | Events handled |
|---|---|---|---|---|
| L0 | none (shared: `@/lib/money`) | every feature | none | none |

## Public API

| Export | Description |
|---|---|
| `can(role, permission)` | True when the role holds the permission; unknown roles hold nothing |
| `requirePermission(role, permission)` | `ok(null)` or a `forbidden` error |
| `defaultWorkspaceName(displayName?)` | `"<name>'s workspace"` or `"My workspace"`, at most 80 characters |
| `roleSchema`, `permissionSchema` | `owner / admin / viewer` and the eleven permission names |
| `createWorkspaceSchema` | `{ name, currency? }`: name trimmed, 1 to 80 characters; `currency` one of the supported codes (case-sensitive); strict |
| `createWorkspace(session, input)` | `Result<{ workspaceId, created }>`; stores `currency` (or `BRL`) only when it creates the workspace, so the first currency wins; idempotent; errors `invalid_input`, `workspace_creation_failed` |
| `getMembership(session)` | `{ id, workspaceId, role }` of the oldest membership, or `null` |
| `getCtx(session)` | `Result<Ctx>`: the session plus the membership and the workspace's `defaultCurrency`, read in one query on every call (BR-5); keys like `workspaceId`, `role` or `defaultCurrency` on the input are overwritten; error `no_membership` |
| `getWorkspaceContext(ctx)` | `WorkspaceContext` for the caller; permissions come from the role; scoped to `ctx` ids |
| `getWorkspaceSettings(ctx)` | `{ defaultCurrency }` of `ctx.workspaceId`, read from the database for every role |
| `workspaceSettingsSchema` | `{ defaultCurrency }`, strict |
| `updateDefaultCurrencySchema` | `{ currency }`, strict: a `workspaceId` or any other key is rejected |
| `updateDefaultCurrency(ctx, input)` | `Result<{ defaultCurrency }>`: validates, requires `workspace:settings`, locks and updates only `ctx.workspaceId`; the same value is a no-op success; errors `invalid_input`, `forbidden` |
| `updateDefaultCurrencyAction(input)` | Server Action: `getSession` → `getCtx` → `updateDefaultCurrency`; errors `unauthenticated`, `no_membership`, `invalid_input`, `forbidden`, `internal_error` (database failure, fixed message) |
| `Session`, `Ctx` | `Session = { userId, displayName?, db }` (`db` runs a transaction under RLS via `withUserDb`); `Ctx = Session & { workspaceId, memberId, role, defaultCurrency }` |
| `workspaceContextSchema` | `workspaceId`, `workspaceName`, `memberId`, `role`, `permissions[]` |

## Permissions (BR-4)

| Permission | owner | admin | viewer |
|---|---|---|---|
| `workspace:read`, `members:read`, `family_data:read`, `own_data:write` | yes | yes | yes |
| `family_data:write`, `members:manage` (not owners) | yes | yes | no |
| `workspace:settings` (change the default currency, ADR-0003) | yes | yes | no |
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
| Span | `workspaces.create_workspace`, `auth.get_ctx`, `workspaces.update_default_currency` | traces |
| Log | `workspaces.workspace.created` (with the `currency` code), `.reused`, `.failed`; `auth.ctx.rejected`; `workspaces.default_currency.changed` (`workspaceId`, `from`, `to`, `role`), `workspaces.default_currency.rejected` (`code`) | structured logs |
| Metric | `workspaces_created_total{currency}`, `workspace_create_total{outcome}`, `workspace_create_duration_ms{outcome}`, `auth_ctx_rejected_total{code,channel}`, `workspace_currency_update_total{outcome}`, `workspace_currency_update_duration_ms{outcome}` | dashboard |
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
- The default currency is the column `workspaces.default_currency` (domain `public.currency_code`, the same list as `SUPPORTED_CURRENCIES`; a test fails when they differ). `create_workspace(p_name, p_currency default null)` replaced `create_workspace(p_name)` (ADR-0003).
- Services never take a workspace or user id from input; they use `session` and `ctx`.
- `getSession` (`src/server/auth`) verifies the user; `getCtx` adds the membership. A user with no workspace is a valid session with `no_membership` from `getCtx`.
- `getSession({ bearerToken })` serves MCP: only OAuth client tokens (with a `client_id` claim) are accepted, and `/api/mcp` composes it with `getCtx` and `requirePermission` (`src/server/mcp` is generic and imports no feature). The discovery document is `/api/mcp/oauth-protected-resource`.
- OAuth client tokens (JWT `client_id` claim) cannot use the Data API or RPC for these tables: restrictive RLS policies, `create_workspace` (`42501`) and `is_member`/`has_role` refuse them in the database (`is_oauth_client()`). MCP reads go through the server (`withUserDb`), which is unaffected.
- Changing the default currency (ADR-0003): a column grant (`update (default_currency)` only) plus the policy `workspaces_update_settings` (`has_role(id, owner, admin)`); the service checks `workspace:settings` first and writes only `ctx.workspaceId`. A `before update` trigger keeps `updated_at` current. The change is a setting: no amount, wallet or other table is touched (BR-3, BR-4).

## Changelog

| Date | Change | PR |
|---|---|---|
| 2026-12-14 | Permissions, schemas and public door | |
| 2026-12-14 | Queries and services | |
| 2026-12-14 | `getCtx` | |
| 2026-12-16 | Create and context signals | |
| 2026-12-17 | Default currency at creation, `Ctx.defaultCurrency`, `getWorkspaceSettings` (ADR-0003) | |
| 2026-12-17 | `workspace:settings` and the default currency update policy (ADR-0003) | |
| 2026-12-17 | `updateDefaultCurrency` and its signals (ADR-0003) | |
| 2026-12-17 | `updateDefaultCurrencyAction` (ADR-0003) | |
