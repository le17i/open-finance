# Observability: auth and workspaces

Source: ADR-0001 section 8. Logger and layer: ADR-0002. Nothing here carries personal data: people and things are identified by id only. This feature has no product screen, so there is no browser signal.

**Status of the backend.** Code uses the OpenTelemetry API only (`src/server/observability/telemetry.ts`); without an SDK registered, spans and metrics are no-ops and only the JSON logs are emitted. Choosing and wiring the SDK and exporter (`instrumentation.ts`) belongs to the platform ADR. **The error tracker is still open question 3** of ADR-0001: until it is decided, errors go to the structured log at `error` level (`workspaces.workspace.failed`, `mcp.tool.failed`, `mcp.request.failed`).

**ADR-0002 field mapping.** The ADR's `event` is the log's `action`; `userId` is `actor.id` (`actor.type = "user"`); the rest of the allowed fields (`workspaceId`, `memberId`, `role`, `code`, `outcome`, `hasWorkspace`, `clientId`, `durationMs`, `tool`, plus `decision`, `permission`, `channel`) are keys of `data`. Every line also has `traceId` and `spanId`.

## Flow

```mermaid
flowchart LR
  A[signInWithGoogleAction] -->|span signin_start, log started| P[Google]
  P --> C[GET /auth/callback]
  C -->|span signin_callback, log completed, auth_signin_total, duration| R[redirect]
  S[getSession] -->|span auth.get_ctx, log+count on rejection| X[getCtx]
  X -->|span auth.get_ctx, log+count no_membership| W[createWorkspace]
  W -->|span create_workspace, log created/reused/failed, counters, duration| DB[(Postgres)]
  M[POST /api/mcp] -->|span mcp.request, mcp_requests_total| T[tool call]
  T -->|span mcp.tool, log tool.called, mcp_tool_calls_total, duration| H[handler]
  M -->|auth.permission.denied| T
```

## Signals

| Surface | Log (`action`, level) | Span | Metrics |
|---|---|---|---|
| `signInWithGoogleAction` | `authentication.signin.started`, info | `authentication.signin_start` | `auth_signin_started_total` |
| `GET /auth/callback` | `authentication.signin.completed`, info (`outcome`, `hasWorkspace`) | `authentication.signin_callback` | `auth_signin_total{outcome,has_workspace}`, `auth_signin_duration_ms{outcome}` |
| `signOutAction` | `authentication.signout.completed`, info | `authentication.signout` | `auth_signout_total` |
| `createWorkspace` | `workspaces.workspace.created` (with the `currency` code, ADR-0003) / `.reused`, info; `.failed`, error | `workspaces.create_workspace` | `workspaces_created_total{currency}`, `workspace_create_total{outcome}`, `workspace_create_duration_ms{outcome}` |
| `updateDefaultCurrency` (ADR-0003) | `workspaces.default_currency.changed`, info (`workspaceId`, `from`, `to`, `role`); `workspaces.default_currency.rejected`, warn (`workspaceId`, `code`); `workspaces.default_currency.failed`, error (`workspaceId`, `code` = `internal_error`, no error text; the action logs it without `workspaceId` when the membership lookup fails) | `workspaces.update_default_currency` | `workspace_currency_update_total{outcome}` (`ok`, `forbidden`, `invalid_input`, `failed` for a database error; `unauthenticated` from the action), `workspace_currency_update_duration_ms{outcome}` |
| `ensureUserSettings` (ADR-0003, from `GET /auth/callback`) | `user_settings.settings.created`, info (new rows only, no data beyond the actor); `user_settings.settings.failed`, error (`code` = `internal_error`, no error text) | `user_settings.ensure` | `user_settings_created_total` |
| `updateLocale` (ADR-0003) | `user_settings.locale.changed`, info (`from`, `to`: locale codes, `from` null when none); `user_settings.locale.rejected`, warn (`code`); `user_settings.locale.failed`, error (`code` = `internal_error`, no error text) | `user_settings.update_locale` | `user_settings_locale_update_total{outcome}` (`ok`, `invalid_input`, `error`; `unauthenticated` from `updateLocaleAction`) |
| `getSession`, `getCtx` | `auth.ctx.rejected`, warn (`code`, `channel`) | `auth.get_ctx` | `auth_ctx_rejected_total{code,channel}` |
| permission check (MCP) | `auth.permission.denied`, warn (`role`, `permission`, `workspaceId`, `memberId`, `channel`) | none | `auth_permission_denied_total{channel}` |
| consent decision | `oauth.consent.decided`, info (`decision`, `clientId`) | `oauth.consent` | `oauth_consent_total{decision}` |
| MCP request | `mcp.request.rejected`, warn (`code`); `mcp.request.failed`, error (`code` = `internal_error`, a storage failure while authenticating, answered with a fixed 500) | `mcp.request` | `mcp_requests_total{outcome}` (`ok`, `unauthenticated`, `internal_error`, `method_not_allowed` for an authenticated GET, tool error codes) |
| MCP tool call | `mcp.tool.called`, info or warn; `mcp.tool.failed`, error | `mcp.<tool>` | `mcp_tool_calls_total{tool,outcome,code}`, `mcp_tool_duration_ms{tool}` |

## Product metrics (8.2)

- **A: onboarding completion.** Share of users with `authentication.signin.completed{hasWorkspace=false}` that have a `workspaces.workspace.created` within 1 hour, over all users with the first event. Join on `actor.id` in a log query (target at least 90% in the first 30 days).
- **B: cross-workspace reads, target 0.** Not measurable at runtime (a leak would not be logged). It is a release gate: pgTAP and integration isolation tests (T-1, AC-14, P-1 to P-3) in CI and in the audit. The trend of `auth_ctx_rejected_total` and `auth_permission_denied_total` is only a proxy.

## Dashboard: Auth and workspaces (8.4)

Panels: sign-ins by `outcome` and `has_workspace`; workspaces created per day and metric A; default currency update attempts by `outcome` (`ok` includes same-currency no-ops; changes are the `workspaces.default_currency.changed` log); rejections by `code` and `channel`; consent decisions; MCP requests by `outcome`; p50 and p95 of `auth_signin_duration_ms`, `workspace_create_duration_ms`, `workspace_currency_update_duration_ms` and `mcp_tool_duration_ms`.

## Alerts (8.3)

| Alert | Condition | Severity | Runbook |
|---|---|---|---|
| Workspace creation failures | `workspace_create_total{outcome="failed"}` above 2% of attempts, at least 5 events, 15 min | high | `create_workspace` errors in Postgres logs; recent migrations; connection pool |
| Sign-in provider errors | `outcome="provider_error"` above 20% of `auth_signin_total`, at least 10 events, 15 min | medium | Supabase Auth and Google status; redirect URL and Google client config |
| Onboarding drop-off | metric A below 90% over 7 days, at least 20 new users | medium | onboarding errors, `workspace_create_total` failures, redirect to `/onboarding` |
| Rejection spike | `auth_ctx_rejected_total{code="unauthenticated"}` above 5 times the 7-day hourly median, 30 min | medium | token or cookie bug, a client sending bad tokens, or an attack |
| MCP OAuth failures | `mcp_requests_total{outcome="unauthenticated"}` above 50%, at least 20 calls, 30 min | medium | OAuth server config, signing keys, consent page, metadata URL |

## Privacy checks (8.5)

- Logs go through the redacting logger; span and metric attributes are allowlisted. Metric attributes are low cardinality and never an id.
- Never captured: email, display name, workspace name, tokens, cookies, authorization codes, the raw callback URL, `next`, the client name, the redirect URI, tool arguments, thrown error text.
- Proved by the `signals*.test.ts` files (see ADR-0001 section 7, Phase 5), which assert allowlisted keys and search every captured signal for hostile values.
