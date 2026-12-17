# Onboarding

| | |
|---|---|
| Spec | SPEC-001 (auth and workspaces) |
| ADRs | [ADR-0001](../../../docs/adr/0001-auth-and-workspaces.md) |
| Owner | @ |
| Status | In development |

## What it does

Decides where a signed-in user goes next and creates their first workspace.

- `getNextStep(session)` answers `"workspace"` while the user has no membership, otherwise `"done"`. It is read-only.
- `createWorkspaceAction(formData)` creates the workspace (and the owner membership) from the `name` field.
- `GET /auth/callback` composes sign-in, session and next step into one redirect.

## Overview diagram

```mermaid
flowchart TD
  G["Google returns to /auth/callback"] --> C[completeSignIn]
  C -->|auth_cancelled| R1["/?auth_error=access_denied"]
  C -->|auth_unavailable| R2["/?auth_error=auth_unavailable"]
  C -->|ok| S[getSession]
  S -->|fails| R2
  S -->|ok| N[getNextStep]
  N -->|done| R3["validated next, or /"]
  N -->|workspace| R4["/onboarding"]
  R4 --> A[createWorkspaceAction]
  A --> W[workspaces.createWorkspace]
```

## Structure

```
src/features/onboarding/
├── README.md
├── index.ts      # public door (server)
├── schemas.ts    # onboardingStepSchema
├── service.ts    # getNextStep
└── actions.ts    # createWorkspaceAction
```

The route lives in `src/app/auth/callback/route.ts`.

## Dependencies

| Level | Depends on (public doors) | Used by | Events emitted | Events handled |
|---|---|---|---|---|
| L6 | `workspaces`, `authentication` (route only) | `/auth/callback`, the onboarding screen | none | none |

## Entry points

| Type | Name | Description |
|---|---|---|
| Route Handler | `GET /auth/callback` | exchanges the code, then redirects by next step; never creates a workspace |
| Server Action | `createWorkspaceAction` | reads only `name`; needs a session, not a membership; does not redirect |
| Service | `getNextStep(session)` | `"workspace"` or `"done"` |

### Redirects of `/auth/callback`

| Outcome | Location |
|---|---|
| `auth_cancelled` | `/?auth_error=access_denied` |
| `auth_unavailable`, or no session after the exchange | `/?auth_error=auth_unavailable` |
| next step `done` | the validated `next`, or `/` |
| next step `workspace` | `/onboarding` (`next` is ignored) |

The code is never part of a redirect.

### Error codes

| Code | Returned by | Meaning |
|---|---|---|
| `unauthenticated` | `createWorkspaceAction` | no valid session |
| `invalid_input` | `createWorkspaceAction` | `name` is missing, not a string, blank or over 80 characters |
| `workspace_creation_failed` | `createWorkspaceAction` | the transaction failed and rolled back |

## Environment variables

| Name | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | yes | origin of the callback redirects |

## Observability

The callback route emits `authentication.signin.completed` (see `authentication`); `createWorkspaceAction` is observed in `workspaces.createWorkspace` (`workspaces.create_workspace` span, `workspace_create_total`). Onboarding adds no signal of its own. Dashboard: [docs/observability/workspaces.md](../../../docs/observability/workspaces.md).

## How to test

```bash
pnpm test src/features/onboarding src/app/auth/callback
```

## Decisions and known limitations

- A repeated `createWorkspaceAction` returns the existing workspace with `created: false` (AC-3).
- The onboarding screen arrives with the frontend work of this phase.

## Changelog

| Date | Change | PR |
|---|---|---|
| 2026-12-14 | Next step, workspace creation and the sign-in callback | |
