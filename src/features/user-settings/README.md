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

## Overview diagram

```mermaid
sequenceDiagram
  participant CB as GET /auth/callback
  participant S as user-settings service
  participant DB as Postgres (RLS)
  CB->>S: ensureUserSettings(session)
  S->>DB: insert own row on conflict do nothing
  DB-->>S: created or not
```

## Structure

```
src/features/user-settings/
├── README.md
├── index.ts     # public door: schemas, services and types
├── schemas.ts   # Zod contracts
├── service.ts   # ensureUserSettings, getUserSettings
└── queries.ts   # Drizzle and SQL on user_settings only
```

## Dependencies

| Level | Depends on (public doors) | Used by | Events emitted | Events handled |
|---|---|---|---|---|
| L0 | none (shared: `@/lib/i18n`) | `/auth/callback`; `onboarding` (Phase 4) | none | none |

## Public API

| Export | Description |
|---|---|
| `SettingsSession` | `{ userId, db }`: any verified session whose `db` runs under RLS as that user |
| `ensureUserSettings(session)` | `{ created }`; inserts the caller's row when missing and never changes values; throws on a database failure |
| `getUserSettings(session)` | `{ preferredLocale, onboardingCompleteAt }` of the caller; both null when nothing is saved |
| `userSettingsSchema` | Zod contract of the settings (strict) |

## Data

| Table | Description | RLS |
|---|---|---|
| `user_settings` | one row per user: `preferred_locale` (`locale_code`, null), `onboarding_complete_at` (null), deleted with the user | select, insert and update with `user_id = auth.uid()`; no delete; OAuth client tokens blocked; `authenticated` may insert `user_id` and update `preferred_locale` only. `onboarding_complete_at` is written only by `mark_onboarding_complete()` (definer, needs a membership) |

## Entry points

| Type | Name | Description |
|---|---|---|
| Route | `GET /auth/callback` | calls `ensureUserSettings` after a successful sign-in |

## Environment variables

None.

## Observability

| Signal | Name | Where to see it |
|---|---|---|
| Span | `user_settings.ensure` | traces |
| Log | `user_settings.settings.created` (info, new rows only), `user_settings.settings.failed` (error, `code` only) | logs |
| Metric | `user_settings_created_total` | metrics |

Signals and privacy rules: [`docs/observability/workspaces.md`](../../../docs/observability/workspaces.md). Only ids and codes are logged, never the error text.

## How to test

```bash
pnpm test src/features/user-settings src/app/auth/callback   # integration (local Supabase)
pnpm test:db                                                 # supabase/tests/user_settings.test.sql
```

## Decisions and known limitations

- The default wallet is not stored here: it is owned by `wallets` (ADR-0003, decision 13).
- `ensureUserSettings` uses raw SQL for the insert because `authenticated` may insert `user_id` only and Drizzle lists every column.
- The locale change and the onboarding result come in the next deliveries of Phase 3.
- `onboarding_complete_at` is a record, not an authorization input: the route guard uses the membership.

## Changelog

| Date | Change | PR |
|---|---|---|
| 2026-12-21 | Feature created: `ensureUserSettings`, `getUserSettings`; callback wiring | this PR |
