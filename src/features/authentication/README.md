# Authentication

| | |
|---|---|
| Spec | SPEC-001 (auth and workspaces) |
| ADRs | [ADR-0001](../../../docs/adr/0001-auth-and-workspaces.md) |
| Owner | @ |
| Status | In development |

## What it does

Signs a person in with Google (PKCE), completes the OAuth callback and signs them out of the current session.
Placeholder: the implementation PR completes this README (the consent actions arrive in Phase 4).

## Dependencies

| Level | Depends on (public doors) | Used by | Events emitted | Events handled |
|---|---|---|---|---|
| L0 | none | `/auth/callback`, sign-in and sign-out screens | none | none |

## Entry points

| Type | Name | Description |
|---|---|---|
| Server Action | `signInWithGoogleAction` | starts Google OAuth, no input |
| Server Action | `signOutAction` | ends this session only |
| Service | `completeSignIn(deps, query)` | callback logic, used by `GET /auth/callback` |

## Environment variables

| Name | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | yes | builds the OAuth `redirectTo` |

## How to test

```bash
pnpm test src/features/authentication
```

## Changelog

| Date | Change | PR |
|---|---|---|
