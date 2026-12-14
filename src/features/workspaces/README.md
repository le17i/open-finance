# Workspaces

| | |
|---|---|
| Spec | SPEC-001 (auth and workspaces) |
| ADRs | [ADR-0001](../../../docs/adr/0001-auth-and-workspaces.md) |
| Owner | @ |
| Status | In development |

## What it does

A workspace is the tenant that owns all data; members belong to it with a role.
Today the feature has the pure permission rules and the Zod contracts. Services, queries and actions arrive in later PRs of the same phase plan.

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
├── index.ts     # public door: rules, schemas and types
├── schemas.ts   # Zod contracts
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

## How to test

```bash
pnpm test:unit src/features/workspaces
```

## Decisions and known limitations

- Creating a workspace needs only a valid session, so it is not a role permission.
- Tables, RLS, services and entry points are not implemented yet.

## Changelog

| Date | Change | PR |
|---|---|---|
| 2026-12-14 | Permissions, schemas and public door | |
