# Authentication

| | |
|---|---|
| Spec | SPEC-001 (auth and workspaces) |
| ADRs | [ADR-0001](../../../docs/adr/0001-auth-and-workspaces.md) |
| Owner | @ |
| Status | In development |

## What it does

Signs a person in with Google (PKCE), completes the OAuth callback and signs them out of the current session.

- Starts Google sign-in and redirects to the provider.
- Exchanges the callback code for a session and validates the return path.
- Signs out this session only; other sessions of the user stay valid.

The consent actions arrive in Phase 4. The `GET /auth/callback` route is added with the onboarding PR; it composes `completeSignIn` with `getSession` and `onboarding.getNextStep`.

## Overview diagram

```mermaid
sequenceDiagram
  actor U as User
  participant A as signInWithGoogleAction
  participant SA as Supabase Auth
  participant G as Google
  participant CB as /auth/callback (onboarding PR)
  participant S as completeSignIn
  participant O as signOutAction

  U->>A: click "Continue with Google"
  A->>SA: signInWithOAuth(google, redirectTo=/auth/callback)
  SA-->>A: authorize URL (PKCE verifier kept in a cookie)
  A-->>U: redirect to the URL
  U->>G: consent
  G-->>CB: code, or error=access_denied
  CB->>S: completeSignIn(deps, query)
  alt error present
    S-->>CB: auth_cancelled (no exchange)
  else exchange fails or no code
    S-->>CB: auth_unavailable
  else code exchanged
    S->>SA: exchangeCodeForSession(code)
    S-->>CB: ok({ next })
  end
  U->>O: sign out
  O->>SA: getUser (getSession)
  O->>SA: signOut(scope local)
  O-->>U: redirect to /
```

## Structure

```
src/features/authentication/
├── README.md
├── index.ts      # public door (server)
├── schemas.ts    # callbackQuerySchema (code, error, safe relative next)
├── service.ts    # completeSignIn
└── actions.ts    # signInWithGoogleAction, signOutAction
```

## Dependencies

| Level | Depends on (public doors) | Used by | Events emitted | Events handled |
|---|---|---|---|---|
| L0 | none (uses `src/server/auth` and `src/lib/supabase`) | `/auth/callback`, sign-in and sign-out screens | none | none |

`getSession` (`src/server/auth`) has two sources: the web cookies and, for MCP, a bearer token. Each rejects the other's tokens (an OAuth client token is not a web session, T-18).

## Entry points

| Type | Name | Description |
|---|---|---|
| Server Action | `signInWithGoogleAction` | starts Google OAuth, no input; redirects |
| Server Action | `signOutAction` | ends this session only (scope local); needs a session, not a membership |
| Service | `completeSignIn(deps, query)` | callback logic, used by `GET /auth/callback` |

### Error codes

| Code | Returned by | Meaning |
|---|---|---|
| `auth_cancelled` | `completeSignIn` | the provider returned `error` (user cancelled, AC-7) |
| `auth_unavailable` | `completeSignIn`, `signInWithGoogleAction`, `signOutAction` | Auth failed or threw, or the callback has no `code` (AC-8) |
| `unauthenticated` | `signOutAction` | no valid session |

Messages never include the code, tokens or emails. An invalid `next` falls back to `/` and never fails the sign-in (T-6).

## Environment variables

| Name | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | yes | builds the OAuth `redirectTo` |

## How to test

```bash
pnpm test src/features/authentication
```

## Decisions and known limitations

- The callback route and the next-step decision live in `onboarding` (higher level), not here.
- Server Actions are not re-exported from a public door that client code imports; screens import `./actions` through the door once they exist.

## Changelog

| Date | Change | PR |
|---|---|---|
| 2026-12-14 | Google sign-in, sign-out and callback logic | |
