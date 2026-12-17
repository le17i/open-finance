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

- Reads and decides the OAuth consent request of an LLM client (Supabase Auth is the OAuth server).

The `GET /auth/callback` route is added with the onboarding PR; it composes `completeSignIn` with `getSession` and `onboarding.getNextStep`.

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

## OAuth consent

`/oauth/consent?authorization_id=...` (a screen built separately) calls `getConsentRequestAction` to show the client name, redirect URI and scopes, then `decideConsentAction(id, "approve" | "deny")` from a POST. The action returns `{ redirectUrl }` and the screen navigates; nothing here redirects. Both need only a session (no membership).

- Data returned is exactly `clientName`, `redirectUri`, `scopes`; the email, user id and client id from Auth are never returned. Logs carry only opaque identifiers: the user id as `actor.id` and the client id as `data.clientId`, never the email.
- `decideConsentAction` loads the details first, which binds the request to the caller in Auth, so a decision never depends on a previous read.
- The `authorization_id` is opaque (32 alphanumeric characters on the local Auth server); a uuid is also accepted. Anything with separators, spaces or paths is `invalid_input`.

## Structure

```
src/features/authentication/
├── README.md
├── index.ts      # public door (server)
├── schemas.ts    # returnPathSchema, callbackQuerySchema, authorizationIdSchema, consentDecisionSchema
├── return-path.ts # of-next cookie: storeReturnPath, takeReturnPath
├── service.ts    # completeSignIn, getConsentRequest, decideConsent
└── actions.ts    # sign-in, sign-out and consent actions
```

## Dependencies

| Level | Depends on (public doors) | Used by | Events emitted | Events handled |
|---|---|---|---|---|
| L0 | none (uses `src/server/auth` and `src/lib/supabase`) | `/auth/callback`, sign-in and sign-out screens | none | none |

`getSession` (`src/server/auth`) has two sources: the web cookies and, for MCP, a bearer token. Each rejects the other's tokens (an OAuth client token is not a web session, T-18).

## Entry points

| Type | Name | Description |
|---|---|---|
| Server Action | `signInWithGoogleAction(next?)` | starts Google OAuth; keeps a valid `next` in the `of-next` cookie; redirects |
| Server Action | `signOutAction` | ends this session only (scope local); needs a session, not a membership |
| Server Action | `getConsentRequestAction(authorizationId)` | pending request for the signed-in user; needs a session |
| Server Action | `decideConsentAction(authorizationId, decision)` | approves or denies; returns `{ redirectUrl }` |
| Service | `completeSignIn(deps, query)` | callback logic, used by `GET /auth/callback` |

### Error codes

| Code | Returned by | Meaning |
|---|---|---|
| `auth_cancelled` | `completeSignIn` | the provider returned `error` (user cancelled, AC-7) |
| `auth_unavailable` | `completeSignIn`, `signInWithGoogleAction`, `signOutAction`, consent actions | Auth failed or threw, or the callback has no `code` (AC-8) |
| `unauthenticated` | `signOutAction`, consent actions | no valid session |
| `invalid_input` | consent actions | bad `authorization_id` or decision |
| `not_found` | consent actions | unknown request, or bound to another user |
| `no_longer_pending` | consent actions | already decided or expired |

Messages never include the code, tokens or emails. An invalid `next` falls back to `/` and never fails the sign-in (T-6).

## Return path

A signed-out user sent to `/sign-in?next=<path>` keeps `<path>` across the Google round trip (audit finding F-01):

- `signInWithGoogleAction(next?)` validates `next` with `returnPathSchema` (the single copy of the rules, also used by `callbackQuerySchema`). A valid value goes in the cookie `of-next` (httpOnly, sameSite lax, path `/auth`, maxAge 600, `secure` in production, read at call time). An invalid or missing value is ignored and sign-in still starts; the cookie is then expired unconditionally, because `Path=/auth` cookies are not sent to `/sign-in`, so the action cannot tell whether a stale one exists. `next` never goes into `redirectTo` or any log.
- `GET /auth/callback` lands a user with a workspace on a valid query `next`, else a valid cookie, else `/`. A user with no workspace always goes to `/onboarding`. The cookie is cleared on every path (success, cancel, failure).
- The cookie logic is in `return-path.ts` (`RETURN_PATH_COOKIE`, `storeReturnPath`, `takeReturnPath`), called from the entry points; `service.ts` still never reads cookies.

**Deviation from ADR-0001 section 4.3:** the ADR says `signInWithGoogleAction` takes no input. It now takes the optional `next`. The ADR is Accepted and is not edited; this README and the audit report record the change.

## Environment variables

| Name | Required | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | yes | builds the OAuth `redirectTo` |

## Observability

| Signal | Name | Where to see it |
|---|---|---|
| Span | `authentication.signin_start`, `authentication.signin_callback`, `authentication.signout`, `oauth.consent` | traces |
| Log | `authentication.signin.started`, `authentication.signin.completed`, `authentication.signout.completed`, `oauth.consent.decided` | structured logs |
| Metric | `auth_signin_started_total`, `auth_signin_total{outcome,has_workspace}`, `auth_signin_duration_ms`, `auth_signout_total`, `oauth_consent_total{decision}` | dashboard |
| Alert | sign-in provider errors | runbook: Supabase Auth and Google status, redirect URL config |

Dashboard: Auth and workspaces, see [docs/observability/workspaces.md](../../../docs/observability/workspaces.md).

No email, name, code, token, redirect URL or client name is ever captured.

## How to test

```bash
pnpm test src/features/authentication
```

## Decisions and known limitations

- The callback route and the next-step decision live in `onboarding` (higher level), not here.
- Server Actions are not re-exported from a public door that client code imports; screens import `./actions` through the door once they exist.

- **First-binder risk (accepted):** an authorization request binds to the first signed-in user who opens it. An attacker who learns a pending `authorization_id` and opens it first while signed in would take the request, and the victim then gets `not_found`. The id is unguessable and short-lived, the attacker can only authorize their own account, and the risk is accepted; pentest scenario P-11 (ADR-0001 section 5) covers it.

## Changelog

| Date | Change | PR |
|---|---|---|
| 2026-12-14 | Google sign-in, sign-out and callback logic | |
| 2026-12-15 | OAuth consent actions | |
| 2026-12-16 | Sign-in, sign-out and consent signals | |
| 2026-12-17 | Keep the return path across the Google sign-in (`of-next` cookie, F-01) | |
