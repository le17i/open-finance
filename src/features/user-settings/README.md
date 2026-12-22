# User settings

| | |
|---|---|
| Spec | SPEC-002 (onboarding, default currency and locale) |
| ADRs | [ADR-0003](../../../docs/adr/0003-onboarding-default-currency-and-locale.md) |
| Owner | @ |
| Status | In development |

## What it does

Every user has one settings row: the preferred locale (`en-US` or `pt-BR`, null until chosen) and when they finished onboarding (null until then). The row is per user, not per workspace, and never decides permissions (BR-16).
- `/auth/callback` creates the row at sign-in (`ensureUserSettings`); a repeat changes nothing (AC-40).
- Routes can read it with `getUserSettings` and pass the locale to `getRequestLocale` in `src/server/i18n`.
- The user changes the locale with `updateLocaleAction` (for the Settings screen); it never touches the workspace (AC-33) and re-renders the app in the new language at once (AC-31).
- Onboarding saves the chosen locale and the completion with `saveOnboardingResult`, inside its finish transaction.

## Overview diagram

```mermaid
sequenceDiagram
  participant CB as GET /auth/callback
  participant S as user-settings service
  participant DB as Postgres (RLS)
  CB->>S: ensureUserSettings(session)
  S->>DB: insert own row on conflict do nothing
  DB-->>S: created or not
  Note over S: later, as the same user
  S->>DB: updateLocale: lock own row, set preferred_locale
  S->>DB: saveOnboardingResult: set preferred_locale, mark_onboarding_complete()
```

## Structure

```
src/features/user-settings/
├── README.md
├── index.ts     # public door: the action, schemas, services and types
├── actions.ts   # updateLocaleAction (Server Action)
├── schemas.ts   # Zod contracts
├── service.ts   # ensureUserSettings, getUserSettings, updateLocale, saveOnboardingResult
└── queries.ts   # Drizzle and SQL on user_settings only
```

## Dependencies

| Level | Depends on (public doors) | Used by | Events emitted | Events handled |
|---|---|---|---|---|
| L0 | none (shared: `@/lib/i18n`) | `/auth/callback`; `onboarding` (Phase 4) | none | none |

## Public API

| Export | Description |
|---|---|
| `updateLocaleAction(input)` | Server Action: `getSession`, then `updateLocale`; on success sets the `of_locale` cookie (httpOnly, `SameSite=Lax`, path `/`, one year) and calls `refresh()`; errors `unauthenticated`, `invalid_input`, `internal_error` (no error text) |
| `SettingsSession` | `{ userId, db }`: any verified session whose `db` runs under RLS as that user |
| `ensureUserSettings(session)` | `{ created }`; inserts the caller's row when missing and never changes values; throws on a database failure |
| `getUserSettings(session)` | `{ preferredLocale, onboardingCompleteAt }` of the caller; both null when nothing is saved |
| `updateLocale(session, input)` | `Result<{ preferredLocale }>`; strict `{ locale }` (`invalid_input` otherwise); creates the row when missing; the same value again is a no-op success; throws on a database failure |
| `saveOnboardingResult(session, { locale })` | sets the locale and calls `mark_onboarding_complete()` in the session's transaction; returns `{ onboardingCompleteAt }` (the first completion wins, the locale is overwritten); throws on invalid input, without a membership or on a database failure, so the caller's transaction rolls back |
| `userSettingsSchema`, `updateLocaleSchema`, `onboardingResultSchema` | Zod contracts (strict) |

## Data

| Table | Description | RLS |
|---|---|---|
| `user_settings` | one row per user: `preferred_locale` (`locale_code`, null), `onboarding_complete_at` (null), deleted with the user | select, insert and update with `user_id = auth.uid()`; no delete; OAuth client tokens blocked; `authenticated` may insert `user_id` and update `preferred_locale` only. `onboarding_complete_at` is written only by `mark_onboarding_complete()` (definer, needs a membership) |

## Entry points

| Type | Name | Description |
|---|---|---|
| Route | `GET /auth/callback` | calls `ensureUserSettings` after a successful sign-in |
| Server Action | `updateLocaleAction` | changes the caller's locale (Settings screen, its own design) |

## Environment variables

None.

## Observability

| Signal | Name | Where to see it |
|---|---|---|
| Span | `user_settings.ensure`, `user_settings.update_locale` (`outcome`) | traces |
| Log | `user_settings.settings.created` (info, new rows only), `user_settings.settings.failed` (error, `code` only); `user_settings.locale.changed` (info, `from`, `to`), `.rejected` (warn, `code`), `.failed` (error, `code`) | logs |
| Metric | `user_settings_created_total`, `user_settings_locale_update_total{outcome}` (`ok`, `invalid_input`, `error`; `unauthenticated` from the action) | metrics |
| Alert | locale save failures: `outcome="error"` above 5 in 15 minutes (ADR-0003, 8.3) | runbook: database errors on `user_settings`, grants after a migration |

Signals and privacy rules: [`docs/observability/workspaces.md`](../../../docs/observability/workspaces.md). Only ids and codes are logged, never the error text.

## How to test

```bash
pnpm test src/features/user-settings src/app/auth/callback   # integration (local Supabase)
pnpm test:db                                                 # supabase/tests/user_settings.test.sql
```

## Decisions and known limitations

- The default wallet is not stored here: it is owned by `wallets` (ADR-0003, decision 13).
- `ensureUserSettings` uses raw SQL for the insert because `authenticated` may insert `user_id` only and Drizzle lists every column.
- No screen calls `updateLocaleAction` yet: the Settings screen has its own design (ADR-0003, section 4.5). AC-31 is proven at the action level.
- The `of_locale` cookie is httpOnly: only the server reads it (`getRequestLocale`).
- `onboarding_complete_at` is a record, not an authorization input: the route guard uses the membership.

## Changelog

| Date | Change | PR |
|---|---|---|
| 2026-12-21 | Feature created: `ensureUserSettings`, `getUserSettings`; callback wiring | #56 |
| 2026-12-21 | `updateLocale` and `saveOnboardingResult` | #57 |
| 2026-12-21 | `updateLocaleAction` | this PR |
