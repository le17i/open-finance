# ADR-0003 · Onboarding, default currency and locale

| Field | Value |
|---|---|
| Status | Accepted |
| Type | product |
| Date | 2026-12-11 |
| Spec | SPEC-002 (`docs/specs/SPEC-002-onboarding-and-default-currency.md`) |
| Design | none for SPEC-002 yet. The starting point is DES-000, the v0 app shell (`docs/designs/v0-app-shell/handoff.md`, section 3.2). Where it conflicts with the spec, the spec wins (section 4.5) |
| Feature | `src/lib/money/` and `src/lib/i18n/` (new, shared), `src/features/workspaces/` (L0), `src/features/user-settings/` (L0, new), `src/features/wallets/` (L1, final phase, after the wallets ADR), `src/features/onboarding/` (L6) |
| Amends | ADR-0001 (Accepted, not edited): `create_workspace` gets an optional currency, `Ctx` gets `defaultCurrency`, the permission map gets `workspace:settings`, `workspaces` gets a one-column update policy, and the onboarding entry point becomes `completeOnboardingAction`. ADR-0002 (Accepted, not edited): `JobEvent` gets an optional `id` for deduplication. Where they differ, this ADR wins for these points only |
| Authors | @le17i (human) · agent: staff (drafted alone: the specialists could not be consulted in this session, see open question 10) |
| Approved by | pending |

---

## 1. Context

SPEC-002 defines the first-run onboarding (three steps: language and default currency, a required first bank account, done), the workspace default currency (seven currencies, `BRL` by default, changed only by the owner or an admin, never converting money), the per-user locale (`en-US` or `pt-BR`) and a per-user settings record (`preferred_locale`, `onboarding_complete_at`, `default_wallet`). It also defines two internal events, "wallet balance negative" (source `onboarding` or `after_onboarding`) and "wallet balance recovered". There is no MCP work (spec section 4, out of scope).

What exists in the code today:

- **ADR-0001 (Accepted, not implemented yet).** `src/features` is empty and `supabase/migrations` has no files. Only the platform pieces of its Phase 0 exist: `src/server/env.ts`, `src/server/db` (`withUserDb`), `src/lib/result.ts` and the test helpers. ADR-0001 owns `workspaces`, `workspace_members`, `create_workspace(p_name)`, `getSession`, `getCtx`, the permission map, the `onboarding` feature (L6) with `getNextStep` and `createWorkspaceAction`, and `/auth/callback`. Every phase of this ADR lands on top of the matching ADR-0001 phase (Delivery table).
- **ADR-0002 (Accepted, merged).** The tool layers exist and are enforced by lint and the dependency graph: `@/lib/supabase` (server and browser clients), `@/lib/jobs` (`registerEvents`, `sendEvent`), `@/lib/email`, and `@/server/observability` (`createLogger`, redaction, trace ids, fakes). This ADR uses them and adds nothing vendor-specific.
- **The wallets spec does not exist.** The spec's first account (US-6), the default wallet (US-9) and the balance events need a wallet model. This ADR delivers currency, locale and user settings first and puts everything that needs a wallet in a final phase that starts only after the wallets ADR is `Accepted` and its schema is merged (spec section 12).
- **Docs that still say `BRL` and `USD` only:** `docs/DOMAIN.md`, `docs/CONVENTIONS.md`, `docs/DESIGN_SYSTEM.md` (rule 7) and `docs/design-system/patterns/wizard.md` (which also says the first account is skippable). They are updated in the phase that changes the behavior (section 4.7).
- **Not installed yet:** Playwright, Testing Library and jsdom (`pnpm e2e` does not exist), and Next.js internationalization. `node_modules` was not available when this ADR was drafted, so the Next.js 16 guide in `node_modules/next/dist/docs/` must be read by `frontend` before Phase 3 (open question 9).

Spec items covered: AC-1 to AC-13, AC-17 to AC-42 (AC-14 to AC-16 were removed from the spec with the MCP scope), BR-1 to BR-19 (including BR-4a).

## 2. Decision

1. **One source of truth per supported list (BR-7, BR-12).** `src/lib/money/currencies.ts` exports `SUPPORTED_CURRENCIES` (`USD`, `EUR`, `BRL`, `GBP`, `JPY`, `CAD`, `AUD`), their ISO 4217 minor-unit digits (`JPY` 0, the others 2) and `currencySchema`. `src/lib/i18n/locales.ts` exports `SUPPORTED_LOCALES` (`en-US`, `pt-BR`) and `localeSchema`. In Postgres, the domains `public.currency_code` and `public.locale_code` carry the same lists as check constraints. An integration test reads the domains' allowed values and compares them with the constants, so the two can never drift.
2. **The default currency is a column, `workspaces.default_currency public.currency_code not null default 'BRL'`** (BR-1, BR-2). The migration's default gives every existing workspace `BRL`. It is a setting, not a unit of money: no other table is read or written when it changes (BR-3, BR-4).
3. **`create_workspace(p_name, p_currency default null)` replaces `create_workspace(p_name)`** (AC-1 to AC-4). A null currency means `BRL`; an unsupported one fails the domain check and nothing is created. The existing workspace is returned unchanged on a repeat call, so the first currency wins (AC-4). The old one-argument function is dropped in the same migration, so there is never an ambiguous overload.
4. **Changing the default currency** uses a column-level grant plus an RLS update policy: `grant update (default_currency) on public.workspaces to authenticated` and the policy `has_role(id, array['owner','admin'])`. The `workspaces` service checks a new permission, `workspace:settings` (owner and admin), before writing, filters by `ctx.workspaceId` only, and the action's schema is strict (`{ currency }`), so a workspace id from input is rejected (BR-5, BR-6, AC-12).
5. **`Ctx` gains `defaultCurrency`** (AC-11). `getCtx` already reads the membership; it joins the workspace in the same query. Features read the currency from `ctx`, never from input (US-4).
6. **A new L0 feature, `user-settings`, owns `public.user_settings`**: one row per user (`user_id` primary key), `preferred_locale public.locale_code null`, `onboarding_complete_at timestamptz null` (BR-16). The row is created at sign-in by `ensureUserSettings(session)` (an idempotent `insert ... on conflict do nothing`), called by the `/auth/callback` route, and the migration backfills a row for every existing user (AC-40). `preferred_locale` is the only column a user can update directly (column grant plus a `user_id = auth.uid()` policy). `onboarding_complete_at` is set only by the definer function `mark_onboarding_complete()`, which requires a membership.
7. **The locale is never empty where it is used** (BR-12 and edge cases). The stored value is nullable (AC-40: "no locale" at first). The effective locale is resolved per request in one function, `resolveLocale`: the saved preference, else the `of_locale` cookie (the language picked in onboarding step 1 before it is saved), else the browser's `Accept-Language` (Portuguese of any region gives `pt-BR`), else `en-US`. Permissions never depend on it (BR-16) and it is never read from `user_metadata`.
8. **Internationalization follows the Next.js App Router guide, without locale sub-paths.** We use the guide's parts that fit an authenticated app: a server-only dictionary loader per locale, `Intl` for numbers and dates, `<html lang>` set from the resolved locale, and locale negotiation from `Accept-Language`. We do not use the guide's `app/[lang]` routing with a proxy redirect, because the locale is a per-user preference that must follow the user on every device and must not change the URL two users share (BR-13, AC-30, AC-31); there is no public, indexable content. Dictionaries are typed TypeScript modules: `pt-BR` must satisfy the shape of `en-US`, so a missing key fails `pnpm typecheck`, and a unit test checks that no value is empty or equal to an untranslated placeholder (BR-15).
9. **Money formatting and parsing live in `src/lib/money`** (BR-4a). `formatMoney(minor, currency, locale)` uses `Intl.NumberFormat` with the currency's digits (AC-29: `US$ 1.234,56` in `pt-BR`, `$1,234.56` in `en-US`). `parseMoneyInput(text, currency, locale)` turns typed text into exact `bigint` minor units without floats, rejects more decimals than the currency allows (none for `JPY`) and accepts a leading minus (BR-11, AC-34).
10. **The onboarding draft is kept for the session in an `httpOnly` session cookie**, `of_onboarding`, scoped to `/onboarding`, `SameSite=Lax`, `Secure` outside localhost, with no `Max-Age` (it ends with the browser session) and cleared on finish and on sign-out. It holds the current step and the choices so far, validated with Zod on every read; it is never trusted at finish, where everything is parsed again (AC-19, BR-9). Nothing is written to the database before finish.
11. **Finishing onboarding is one database transaction** (BR-9, AC-20, AC-21). `onboarding.completeOnboarding(session, draft)` opens one `withUserDb` transaction and passes a transaction-bound session to each owner's service: `workspaces.createWorkspace` (with the currency), `userSettings.saveOnboardingResult` (locale, `mark_onboarding_complete()`) and, from Phase 5, `wallets.createWallet` and `wallets.setDefaultWallet`. Any failure rolls everything back and the user stays on the done step with a retry (AC-21). A repeated finish returns the existing workspace and creates no second wallet (AC-4, edge case "double click"). Each feature still writes only its own tables (`docs/ARCHITECTURE.md` rule 4); only the transaction is shared.
12. **The route guard decides where a signed-in user goes, using membership, as in ADR-0001.** The signed-in app layout calls `onboarding.getNextStep(session)` and redirects to `/onboarding` without a membership (AC-17); the onboarding layout redirects to `/` with one (AC-18). `onboarding_complete_at` is a record of completion, not an authorization input, so tampering with it gains nothing.
13. **The default wallet is owned by `wallets` (L1), not by `user_settings` (L0)** (Phase 5). Foreign keys must point down the feature graph (`docs/ARCHITECTURE.md` rule 4), and `user_settings` sits below `wallets`. `wallets` gets `public.default_wallets` (`user_id`, `workspace_id`, `wallet_id`, primary key `(user_id, workspace_id)`), with a composite foreign key that makes Postgres reject anything that is not a bank account of the same workspace (AC-38, BR-17). The product's "settings record" is the composition `getUserSettings` + `getDefaultWallet` that routes show together. This is the one place where the ADR departs from the spec's storage note; open question 1.
14. **Balance events belong to `wallets`** (Phase 5, BR-18, BR-19): `wallets/balance.turned_negative` (`source`: `onboarding` or `after_onboarding`) and `wallets/balance.recovered`, defined in `src/features/wallets/events.ts` and sent through `@/lib/jobs` `sendEvent`. A pure rule, `balanceTransition(before, after)`, returns `turned_negative`, `recovered` or `none`, so an event is emitted only on a sign change (AC-41, AC-42). `wallets.emitBalanceTransition(ctx, change)` is the one function every later balance change must call; the transactions ADR wires it into its create, update and delete paths. Payloads carry ids, the currency and the amount, never names or institutions, and stay internal. Each event has a deterministic `id` so Inngest drops duplicates (AC-35 "exactly one").
15. **Workspace naming stays out of onboarding** (spec out of scope). The finish uses ADR-0001's `defaultWorkspaceName(displayName)`. ADR-0001's `createWorkspaceAction` has no screen calling it once `completeOnboardingAction` exists, so Phase 4 removes it.
16. **No MCP tool is added or changed** (section 4.4).

```mermaid
flowchart LR
  subgraph shared[src/lib, domain-free]
    M["money: currencies, formatMoney, parseMoneyInput"]
    I["i18n: locales, resolveLocale, dictionaries, formatDate"]
  end
  ONB["onboarding (L6): draft, guard, completeOnboarding"] --> WS["workspaces (L0): default_currency, Ctx"]
  ONB --> US["user-settings (L0): user_settings, locale"]
  ONB --> WA["wallets (L1, Phase 5): first wallet, default_wallets, balance events"]
  WA --> WS
  WS --> M
  US --> I
  WA --> M
  WA --> J["@/lib/jobs sendEvent"]
  CB["/auth/callback route"] --> US
```

## 3. Alternatives considered

**Storage of the supported currencies and locales**

| Option | Pros | Cons | Why not |
|---|---|---|---|
| A (chosen) · `text`-based domains with a check list, mirrored by a TS constant and a drift test | One SQL definition reused by every column; the list can grow or shrink in one migration; easy to test | Two lists (SQL and TS) to keep equal | — |
| B · Postgres `enum` | Compact; typed in Drizzle | A value cannot be removed; `alter type ... add value` has transaction limits; harder to keep equal to the constant | Harder to evolve for little gain |
| C · a `currencies` table with digits | Digits in the database too | A join or FK on every money table for static data; digits are only needed in TS | Overkill for seven fixed values |

**Changing the default currency**

| Option | Pros | Cons | Why not |
|---|---|---|---|
| A (chosen) · column grant on `default_currency` plus an `owner`/`admin` update policy | Plain Drizzle update under RLS; no other column writable; role checked by the database and the service | Adds the first update policy to `workspaces` | — |
| B · definer function `set_default_currency(ws, currency)` | Mirrors `create_workspace` | Takes a workspace id argument that must be re-checked; more SQL to audit | No benefit over A |

**Where the user settings live**

| Option | Pros | Cons | Why not |
|---|---|---|---|
| A (chosen) · new L0 feature `user-settings` with `user_settings` (locale, onboarding completion); default wallet in `wallets` | Keeps foreign keys pointing down; any feature can read the locale; no upward import | The product's single "settings record" is two rows in two features | — |
| B · one `user_settings` table with `default_wallet_id` | Matches the spec note literally | FK from an L0 table up to `wallets` (L1); the L0 service cannot check "bank account of my workspace" without importing `wallets` | Breaks rule 4 of the feature graph |
| C · settings inside `onboarding` (L6) | Close to the flow | Features below L6 (notifications, reports) could never read the locale | Blocks later features |
| D · settings in `workspaces` | No new feature | Locale is per user, not per workspace (BR-13); mixes concerns | — |

**Internationalization**

| Option | Pros | Cons | Why not |
|---|---|---|---|
| A (chosen) · guide's dictionary and negotiation approach, locale from the user's settings, no URL prefix | Same URL for every user; follows the user across devices; no redirects in the proxy (which may not read data) | Not the guide's default routing | — |
| B · `app/[lang]` sub-paths with a proxy redirect (the guide's example) | Standard; shareable localized URLs | Locale in the URL fights a per-user preference (AC-30, AC-31); the proxy would need the saved locale, a data access it may not do | Wrong fit for an authenticated app |
| C · a library such as `next-intl` | Rich features | New dependency for two locales; overlaps with what the guide shows with plain modules | Not needed yet (`docs/CONVENTIONS.md`, dependencies) |

**Onboarding draft**

| Option | Pros | Cons | Why not |
|---|---|---|---|
| A (chosen) · `httpOnly` session cookie scoped to `/onboarding` | Server renders the right step and language; nothing in the database before finish (BR-9); ends with the browser session | Holds the account name and institution in a cookie on the user's device | — |
| B · a draft table | Resumes across devices | Stores data for users who abandon (BR-9 says nothing is created); needs RLS and cleanup | Against BR-9 |
| C · `sessionStorage` | No server code | Lost when a phone closes the tab (AC-19); the server cannot render step 1 in the chosen language | Fails AC-19 |

**Atomic finish**

| Option | Pros | Cons | Why not |
|---|---|---|---|
| A (chosen) · one `withUserDb` transaction, each owner's service runs with the transaction-bound session | All-or-nothing; each feature writes only its tables | Services must accept the session's executor instead of opening their own transaction | — |
| B · one SQL function that writes workspaces, settings and wallets | One round trip | One feature's SQL writes three features' tables | Breaks table ownership |
| C · sequential calls with compensation | Simple services | Half-created state on a crash (AC-21) | Fails AC-21 |

**Balance events delivery**

| Option | Pros | Cons | Why not |
|---|---|---|---|
| A (chosen) · `sendEvent` after commit, deterministic event `id` | Simple; Inngest deduplicates retries | An event can be lost if sending fails after commit (logged and alerted) | — |
| B · transactional outbox table plus a relay job | Never loses an event | A table, a job and a relay for an internal signal nobody consumes yet | Deferred until a consumer needs it (section 10) |

## 4. Technical design

### 4.1 Data model (Drizzle + Supabase Postgres)

Migrations are hand-written SQL in `supabase/migrations/` (ADR-0001), mirrored in `src/db/schema/*.ts`, with the drift test. All are forward-only; rollback is in section 9.

**Phase 1 · `<ts>_currency_domain.sql` and `<ts>_workspace_default_currency.sql`** (after ADR-0001's workspace migrations)

- `create domain public.currency_code as text check (value in ('USD','EUR','BRL','GBP','JPY','CAD','AUD'))`. Values are upper case; lower case is rejected (edge case).
- `alter table public.workspaces add column default_currency public.currency_code not null default 'BRL'` (BR-1, BR-2; existing rows get `BRL`).
- `drop function public.create_workspace(text)`; `create function public.create_workspace(p_name text, p_currency public.currency_code default null) returns table (workspace_id uuid, created boolean)`, `security definer`, `set search_path = ''`, same lock and idempotency as ADR-0001, inserting `coalesce(p_currency, 'BRL')`. Grants as in ADR-0001 (`authenticated` only).

**Phase 2 · `<ts>_workspace_settings_update.sql`**

- `grant update (default_currency) on public.workspaces to authenticated` (no other column).
- Policy `workspaces_update_settings` for `update` to `authenticated`, `using (public.has_role(id, array['owner','admin']))` and `with check` the same.
- `updated_at` is maintained by the existing trigger (ADR-0001); if none exists, the migration adds a `before update` trigger that sets it.

**Phase 3 · `<ts>_user_settings.sql`**

- `create domain public.locale_code as text check (value in ('en-US','pt-BR'))`.
- `public.user_settings`: `user_id uuid primary key references auth.users(id) on delete cascade`, `preferred_locale public.locale_code null`, `onboarding_complete_at timestamptz null`, `created_at`, `updated_at`. `on delete cascade` because the row has no meaning without the user and holds no financial data (privacy, section 5.2).
- Backfill: `insert into public.user_settings (user_id) select id from auth.users on conflict do nothing` (AC-40, existing users).
- RLS enabled. Policies: `select` and `update` with `user_id = (select auth.uid())`; `insert` with `with check (user_id = (select auth.uid()))`; no `delete` policy. Grants: `select`, `insert (user_id)`, `update (preferred_locale)` to `authenticated`; nothing to `anon`.
- `public.mark_onboarding_complete() returns timestamptz`: `security definer`, `set search_path = ''`, raises without `auth.uid()` or without a membership, sets `onboarding_complete_at = coalesce(onboarding_complete_at, now())` (the first completion wins) and returns it.

**Phase 5 · `<ts>_default_wallets.sql`** (after the wallets ADR's schema, owned by `wallets`; table and column names of `wallets` are confirmed against that ADR before this phase starts)

- Requires on `public.wallets` a unique key `(id, workspace_id, kind)` (added here if the wallets ADR does not add it).
- `public.default_wallets`: `user_id uuid references auth.users(id) on delete cascade`, `workspace_id uuid`, `wallet_id uuid`, `kind text not null default 'bank_account' check (kind = 'bank_account')`, `updated_at`; primary key `(user_id, workspace_id)`; foreign key `(wallet_id, workspace_id, kind) references public.wallets (id, workspace_id, kind) on delete cascade`. The composite key makes a card, an investment or a wallet of another workspace impossible (AC-38, BR-17). Deleting the wallet removes the default (edge case "default wallet deleted"; archiving is decided by the wallets spec).
- RLS: `select`, `insert`, `update`, `delete` with `user_id = (select auth.uid()) and public.is_member(workspace_id)`, and for writes also `public.can_see_wallet(wallet_id)`.
- The opening balance is the wallets ADR's concern (`bigint` minor units plus the wallet's own `currency public.currency_code`); this ADR only requires that it accepts zero and negative values (BR-11).

### 4.2 Contracts (Zod)

`src/lib/money/currencies.ts` (pure, domain-free):
- `SUPPORTED_CURRENCIES` (tuple), `type CurrencyCode`, `CURRENCY_MINOR_DIGITS: Record<CurrencyCode, 0 | 2>`, `DEFAULT_CURRENCY = "BRL"`, `currencySchema = z.enum(SUPPORTED_CURRENCIES)` (case-sensitive).

`src/lib/i18n/locales.ts`:
- `SUPPORTED_LOCALES`, `type Locale`, `FALLBACK_LOCALE = "en-US"`, `localeSchema = z.enum(SUPPORTED_LOCALES)`.

`src/features/workspaces/schemas.ts` (extends ADR-0001):
- `createWorkspaceSchema` gets `currency: currencySchema.optional()`; still strict.
- `updateDefaultCurrencySchema = z.strictObject({ currency: currencySchema })` (AC-8, AC-12).
- `workspaceSettingsSchema` (`defaultCurrency`), the read model for Settings (AC-10).

`src/features/user-settings/schemas.ts`:
- `updateLocaleSchema = z.strictObject({ locale: localeSchema })` (AC-32).
- `userSettingsSchema` (`preferredLocale: Locale | null`, `onboardingCompleteAt: Date | null`).

`src/features/onboarding/schemas.ts`:
- `onboardingStepSchema` becomes the draft step: `"preferences" | "first_account" | "done"` (ADR-0001's `getNextStep` keeps its own `"workspace" | "done"` output).
- `preferencesStepSchema = z.strictObject({ locale: localeSchema, currency: currencySchema })`.
- `firstAccountStepSchema = z.strictObject({ name: trimmed 1..80, institution: trimmed 1..80, openingBalance: string })`, refined with `parseMoneyInput` against the draft's currency and locale into `openingBalanceMinor: bigint` (AC-25, AC-34). Error messages are stable keys (`account_name_required`, `institution_required`, `amount_invalid`, `amount_too_many_decimals`), translated by the UI. There is no `scope` field: "Only me" is fixed and "Family" is display-only (AC-23).
- `onboardingDraftSchema` (cookie): `{ v: 1, step, locale?, currency?, account?: { name, institution, openingBalanceMinor: string } }`; an unreadable or invalid cookie is treated as an empty draft at step 1.

`src/features/wallets/events.ts` (Phase 5, emitted by `wallets`):
- `balanceTurnedNegativeEventSchema`: `{ workspaceId: uuid, walletId: uuid, currency: currencySchema, balanceMinor: string (integer, negative), source: "onboarding" | "after_onboarding", occurredAt: ISO datetime }`.
- `balanceRecoveredEventSchema`: `{ workspaceId, walletId, currency, balanceMinor: string (integer, zero or positive), occurredAt }`.
- `balanceMinor` is a string because JSON has no `bigint`.

`src/features/wallets/schemas.ts` (Phase 5): `setDefaultWalletSchema = z.strictObject({ walletId: z.uuid() })`.

### 4.3 Backend

**Shared libraries (`src/lib`, pure, no I/O, no feature imports)**

| Function | File | Behavior |
|---|---|---|
| `formatMoney(minor, currency, locale)` | `src/lib/money/format.ts` | `Intl.NumberFormat(locale, { style: "currency", currency, minimumFractionDigits: d, maximumFractionDigits: d })` on `bigint` (formatted as a decimal string, never through `Number` for large values) |
| `parseMoneyInput(text, currency, locale)` | `src/lib/money/parse.ts` | `Result<bigint>`: accepts the locale's decimal and group separators, a leading `-`, at most `d` decimals; rejects letters, several separators in the wrong place, more decimals, empty text, and absolute values above `10^15` minor units |
| `negotiateLocale(acceptLanguage)` | `src/lib/i18n/negotiate.ts` | `pt-BR` for any `pt` tag with q > 0 ranked above every `en` tag, otherwise `en-US` (AC-26, AC-27). A small parser; no new dependency |
| `resolveLocale({ saved, cookie, acceptLanguage })` | `src/lib/i18n/resolve.ts` | the order in decision 7; invalid values are ignored |
| `formatDate(date, locale, style)` | `src/lib/i18n/format.ts` | `Intl.DateTimeFormat`, styles `short` and `long` as in the v0 handoff section 8 |
| `createTranslator(dictionary)` | `src/lib/i18n/translate.ts` | typed `t(key, params?)` over a dictionary |

**Server-side i18n wiring (`src/server/i18n`, server-only, no feature imports)**
- `getRequestLocale(saved)`: reads the `of_locale` cookie and `Accept-Language` through `next/headers` and calls `resolveLocale`. The saved value is passed in by the route (routes compose features).
- `getDictionary(locale)`: dynamic import of the locale's dictionary module, as in the guide.
- Dictionaries: `src/i18n/dictionaries/en-US.ts` and `pt-BR.ts`, namespaced by area (`common`, `onboarding`, `settings`, `errors`); `pt-BR` is declared `satisfies Dictionary` where `Dictionary` is derived from `en-US` (BR-15). `docs/ARCHITECTURE.md` section 1 gets the `src/i18n/` and `src/server/i18n/` rows (Phase 3).

**Service functions**

| Function | Feature | Behavior | Errors |
|---|---|---|---|
| `createWorkspace(session, input)` | `workspaces` | ADR-0001 plus `currency` passed to `create_workspace` (AC-1, AC-2, AC-4) | `invalid_input`, `workspace_creation_failed` |
| `getCtx(session)` | `workspaces` | ADR-0001 plus `defaultCurrency` from the same query (AC-11) | `no_membership` |
| `getWorkspaceSettings(ctx)` | `workspaces` | `{ defaultCurrency }` for every role (AC-10) | none |
| `updateDefaultCurrency(ctx, input)` | `workspaces` | `requirePermission(ctx, "workspace:settings")`, update `where id = ctx.workspaceId`; same value is a no-op success; logs the change (BR-8) | `forbidden`, `invalid_input` |
| `ensureUserSettings(session)` | `user-settings` | insert own row on conflict do nothing; never changes values (AC-40) | none (throws on database failure) |
| `getUserSettings(session)` | `user-settings` | own row (`preferredLocale`, `onboardingCompleteAt`) | none |
| `updateLocale(session, input)` | `user-settings` | update own `preferred_locale` (AC-31, AC-32); never touches the workspace (AC-33) | `invalid_input` |
| `saveOnboardingResult(session, { locale })` | `user-settings` | inside the finish transaction: set `preferred_locale`, call `mark_onboarding_complete()` | throws (rolls back) |
| `getNextStep(session)` | `onboarding` | unchanged (ADR-0001): `"workspace"` without a membership, else `"done"` | none |
| `readDraft(cookie)` / `advanceDraft(draft, step, input)` | `onboarding` (`rules.ts`, pure) | parse the cookie; validate a step's input and move forward or back; never skips step 2 (AC-24) | `invalid_input` with field keys |
| `completeOnboarding(session, draft)` | `onboarding` | re-validate the whole draft; one transaction: `createWorkspace` → `saveOnboardingResult` → (Phase 5) `createWallet` + `setDefaultWallet`; after commit (Phase 5) `emitBalanceTransition` for a negative opening balance | `onboarding_incomplete`, `onboarding_failed` |
| `createWallet(ctx, input)` | `wallets` | owned by the wallets ADR; called with `kind: "bank_account"`, scope individual, `currency: ctx.defaultCurrency` (AC-23) | per the wallets ADR |
| `setDefaultWallet(ctx, input)` | `wallets` | upsert own `default_wallets` row; the composite key rejects non-bank or foreign wallets, mapped to `wallet_not_eligible` (AC-37, AC-38) | `wallet_not_eligible`, `invalid_input` |
| `getDefaultWallet(ctx)` | `wallets` | own default wallet id or `null` | none |
| `resolvePaymentSourceWallet(ctx, chosenWalletId?)` | `wallets` | the chosen bank account, else the default, else `default_wallet_required` so the UI asks the user (AC-39). Transactions call it for card invoice payments and investment movements | `default_wallet_required`, `wallet_not_eligible` |
| `emitBalanceTransition(ctx, { walletId, currency, beforeMinor, afterMinor, source })` | `wallets` | `balanceTransition` rule, then `sendEvent` with `id` `balance:<walletId>:<transition>:<changeId>`; returns without sending for `none` (AC-35, AC-41, AC-42) | logs `job_send_failed`, never fails the caller |

Services run with the `db` executor carried by the session or `Ctx` (ADR-0001). When `completeOnboarding` passes a transaction-bound session, they join that transaction instead of opening their own; `withUserDb` is called once per request path.

**Entry points**

| Action / route | Feature | Behavior |
|---|---|---|
| `updateDefaultCurrencyAction(input)` | `workspaces` | `getSession` → `getCtx` → `updateDefaultCurrencySchema` → service → `Result`. Unauthenticated is `unauthenticated` (AC-13). Called by the Settings screen (its own design) |
| `updateLocaleAction(input)` | `user-settings` | `getSession` → schema → service; sets the `of_locale` cookie too and calls `refresh()` so the app re-renders in the new language at once (AC-31) |
| `saveOnboardingStepAction(formData)` | `onboarding` | `getSession`; rejects users with a membership (AC-18); validates the step with the shared schema; writes the draft cookie; on step 1 also sets `of_locale` so the page re-renders in the chosen language (AC-28) |
| `goBackOnboardingStepAction()` | `onboarding` | moves the draft one step back, keeping the values |
| `completeOnboardingAction()` | `onboarding` | `getSession` → `readDraft` → `completeOnboarding` → clears the draft and redirects to `/` on success; returns the error for the done step otherwise (AC-20, AC-21) |
| `setDefaultWalletAction(input)` | `wallets` (Phase 5) | `getSession` → `getCtx` → schema → service (AC-37, AC-38) |
| `GET /auth/callback` | route | ADR-0001 behavior plus `userSettings.ensureUserSettings(session)` after a successful exchange (AC-40) |
| `signOutAction` | `authentication` | ADR-0001 behavior plus deleting the `of_onboarding` cookie |

- **ADR-0001's `createWorkspaceAction` is removed** in Phase 4 together with its tests; `completeOnboardingAction` is the only entry point that creates a workspace.
- **Permissions (amends ADR-0001's map):** `workspace:settings` is granted to `owner` and `admin`, not `viewer` (BR-5). `workspace:manage` stays owner-only.
- **Tool layers used:** `@/lib/supabase` (session, through ADR-0001's `getSession`), `@/lib/jobs` `sendEvent` (Phase 5), `@/server/observability` `createLogger` (every phase), `@/server/db` `withUserDb`. No email. **Layer change:** `JobEvent` gets an optional `id: string`, passed to Inngest for deduplication; additive, with a test in `src/lib/jobs/layer.test.ts` (amends ADR-0002).
- **Inngest:** no function in this ADR. The events are registered in `src/server/inngest/registry.ts` (created here if it does not exist yet) so `sendEvent` accepts them; consumers come with their own specs (BR-18).
- **Resend:** none (locale in emails is out of scope).

### 4.4 MCP

None. SPEC-002 explicitly excludes any MCP tool or other LLM-facing surface (spec sections 4 and 10).

| Spec goal / AC / BR | LLM intent | Tool | New or extend | Scope | Side effects | `confirm` | Notes |
|---|---|---|---|---|---|---|---|
| none | none | none | none | n/a | n/a | n/a | out of scope by the spec |

- **Not exposed via MCP:** onboarding, the default currency change, the locale and the default wallet. All are web-only for now, by the spec's decision. When an LLM needs the currency to read amounts, a later spec can extend `workspaces_get_context` (additive output field) or add a settings tool.
- **Contract changes to existing tools:** none. `workspaces_get_context` (ADR-0001) keeps its output unchanged even though `Ctx` now carries `defaultCurrency`; its output schema is explicit, so the new field does not leak into it (checked by its existing test).
- **Descriptions:** none.

### 4.5 Frontend

**Design.** There is no SPEC-002 design (`docs/designs/SPEC-002-*` does not exist). `frontend` follows `docs/DESIGN_SYSTEM.md`, the wizard and forms patterns, and the v0 onboarding in `docs/designs/v0-app-shell/handoff.md` section 3.2 (`prototype/Onboarding.dc.html`), with these differences, where the spec wins:

| v0 handoff | SPEC-002 (wins) |
|---|---|
| Step 1 is currency only | Step 1 is language and currency (AC-26 to AC-28) |
| Two currencies, `BRL` and `USD` | Seven currencies (BR-1) |
| Step 2 skippable ("Skip for now") | No skip (AC-24) |
| Institution optional | Institution required (AC-25) |
| Scope "Only me" / "Family" both selectable | "Family" shown disabled (AC-23) |
| Desktop artboards only | Mobile first at 360px (AC-22) |

Open question 8 asks whether to run `/write-design SPEC-002` before Phase 4.

**Routes (App Router)**

| Route | Kind | Notes |
|---|---|---|
| `src/app/(app)/layout.tsx` | Server | the signed-in shell's guard: `getSession`, `getNextStep`, redirect to `/onboarding` without a membership (AC-17). Every app page is under this group |
| `src/app/onboarding/layout.tsx` | Server | `getSession`; redirect to `/` with a membership (AC-18); centered `Card` `max-w-xl`, mobile full width |
| `src/app/onboarding/page.tsx` | Server | reads the draft and renders the current step (AC-19); passes the dictionary's `onboarding` namespace as props |
| `src/app/onboarding/loading.tsx`, `error.tsx` | Server, Client | skeleton card; error card with "Try again" |
| `src/app/layout.tsx` | Server | `<html lang>` from the resolved locale; the dictionary is loaded per page, not in the root layout |

**Components** (`src/features/onboarding/components/`, exported through `client.ts`; Client only where there is interaction)

- `OnboardingProgress` (Server): "Step N of 3" in a polite live region, step labels, current one with `aria-current="step"`, optional `Progress`.
- `PreferencesStep` (Client): language `RadioGroup` as cards (English (United States), Português (Brasil)), pre-selected from the resolved locale (AC-26, AC-27); changing it submits `saveOnboardingStepAction` for the language only, so the step re-renders in that language at once (AC-28). Currency `RadioGroup` as cards, one per supported currency with code and name, default `BRL`; one column on mobile, two from `md:`.
- `FirstAccountStep` (Client): `Field` + `Input` name, `Field` + `Input` institution, opening balance `InputGroup` with the currency addon and `inputMode="decimal"` (no decimals hint for `JPY`), the scope radio cards with "Family" `disabled` and an explanation (AC-23). Errors under each field, focus moves to the first invalid field (AC-25). No skip button (AC-24).
- `DoneStep` (Client): summary `dl` (language, currency, account name, institution, opening balance formatted with `formatMoney`) with "Edit" links back to each step, a line saying existing amounts are never converted (spec risk), "What's next" links (add a card, track a bill, set a budget), and Finish. Finish uses `useActionState`: pending disables it with a spinner; an error shows an `Alert variant="destructive"` with retry (AC-21).
- Footer: Back (`ghost`, hidden on step 1) left, Continue / Finish right; on mobile the footer stacks with the primary button full width; touch targets at least 44px.
- Every string comes from the dictionary; amounts through `formatMoney`, dates through `formatDate`.

**shadcn components to add:** `card`, `radio-group`, `field`, `label`, `input`, `input-group`, `progress`, `alert`, `skeleton`, `spinner` (or `Loader2` from lucide in the button). No custom components.

**Data loading:** Server Components read the draft and the dictionary; mutations are Server Actions only. No client fetch.

**States:** step validation error (stays, field errors, focus); finish pending; finish error with retry; resume at the stored step; user with a workspace redirected; loading skeleton; route error card.

**Accessibility (AC-22):** focus moves to the step heading on each step change; the live region announces "Step N of 3"; radio cards are real radios with labels; the disabled "Family" option has `aria-disabled` and its reason in text; errors use `aria-invalid` and `aria-describedby`; everything works with the keyboard alone; no horizontal scroll at 360px; light and dark themes.

**Settings screen:** out of scope (spec). The actions it needs (`updateDefaultCurrencyAction`, `updateLocaleAction`, `setDefaultWalletAction`) exist after this ADR. AC-31's "switches at once" is proven by an integration test of `updateLocaleAction` and by the E2E of the onboarding language switch (AC-28), which uses the same mechanism (locale cookie, `refresh`, server render). No test-only screen is added.

### 4.6 Diagrams

**Data model** (`erDiagram`): new and changed tables. `WALLETS` belongs to the wallets ADR and is shown only for the foreign key.

```mermaid
erDiagram
  AUTH_USERS ||--|| USER_SETTINGS : "has one"
  AUTH_USERS ||--o{ WORKSPACE_MEMBERS : "is"
  WORKSPACES ||--o{ WORKSPACE_MEMBERS : "has"
  AUTH_USERS ||--o{ DEFAULT_WALLETS : "chooses"
  WORKSPACES ||--o{ DEFAULT_WALLETS : "scopes"
  WALLETS ||--o{ DEFAULT_WALLETS : "is default in"
  WORKSPACES {
    uuid id PK
    text name
    currency_code default_currency "NEW, not null, default BRL"
    timestamptz created_at
    timestamptz updated_at
  }
  USER_SETTINGS {
    uuid user_id PK "auth.users.id"
    locale_code preferred_locale "null until chosen"
    timestamptz onboarding_complete_at "null until finish"
    timestamptz created_at
    timestamptz updated_at
  }
  DEFAULT_WALLETS {
    uuid user_id PK
    uuid workspace_id PK
    uuid wallet_id FK "with workspace_id and kind"
    text kind "always bank_account"
    timestamptz updated_at
  }
  WALLETS {
    uuid id PK
    uuid workspace_id FK
    text kind
    currency_code currency
  }
```

**Finish onboarding** (`sequenceDiagram`, AC-20, AC-21, AC-35):

```mermaid
sequenceDiagram
  participant U as User (done step)
  participant A as completeOnboardingAction
  participant O as onboarding.completeOnboarding
  participant W as workspaces.createWorkspace
  participant S as userSettings.saveOnboardingResult
  participant WA as wallets (Phase 5)
  participant DB as Postgres (RLS, one transaction)
  participant J as lib/jobs sendEvent
  U->>A: Finish
  A->>A: getSession, read and re-validate the draft cookie
  A->>O: completeOnboarding(session, draft)
  O->>DB: begin (withUserDb)
  O->>W: createWorkspace(txSession, currency)
  W->>DB: create_workspace(name, currency)
  DB-->>W: workspace id, created
  O->>S: saveOnboardingResult(txSession, locale)
  S->>DB: update preferred_locale, mark_onboarding_complete()
  O->>WA: createWallet(txCtx, bank account, opening balance)
  O->>WA: setDefaultWallet(txCtx, wallet id)
  alt any step fails
    DB-->>O: rollback, nothing created
    O-->>A: onboarding_failed
    A-->>U: stay on done step, error and retry
  else all succeed
    DB-->>O: commit
    opt opening balance below zero
      O->>WA: emitBalanceTransition(source onboarding)
      WA->>J: wallets/balance.turned_negative (deterministic id)
    end
    O-->>A: ok
    A-->>U: clear draft, redirect to dashboard
  end
```

**Change the default currency** (`sequenceDiagram`, AC-5 to AC-13):

```mermaid
sequenceDiagram
  participant C as Settings screen (later)
  participant A as updateDefaultCurrencyAction
  participant X as getSession, getCtx
  participant S as workspaces.updateDefaultCurrency
  participant DB as Postgres (RLS)
  C->>A: { currency }
  A->>X: session and Ctx
  alt no valid session
    X-->>A: unauthenticated
  else
    A->>A: strict schema (extra keys such as workspaceId rejected)
    A->>S: updateDefaultCurrency(ctx, input)
    S->>S: requirePermission workspace:settings
    alt viewer
      S-->>A: forbidden
    else owner or admin
      S->>DB: update workspaces set default_currency where id = ctx.workspaceId
      DB-->>S: one row (policy has_role owner, admin)
      S-->>A: ok, log workspaces.default_currency.changed
    end
  end
```

**Locale resolution** (`flowchart`, decision 7):

```mermaid
flowchart TD
  R([Request]) --> S{Signed in and preferred_locale saved?}
  S -- yes --> L1[Use saved locale]
  S -- no --> C{of_locale cookie valid?}
  C -- yes --> L2[Use cookie locale]
  C -- no --> A{Accept-Language prefers pt?}
  A -- yes --> L3[pt-BR]
  A -- no --> L4[en-US]
  L1 & L2 & L3 & L4 --> H[html lang, dictionary, Intl formatting]
```

**Onboarding steps** (`stateDiagram-v2`, the draft's `step`; no skip):

```mermaid
stateDiagram-v2
  [*] --> Preferences: no workspace, empty draft
  Preferences --> FirstAccount: Continue (valid locale and currency)
  FirstAccount --> Preferences: Back
  FirstAccount --> Done: Continue (valid name, institution, balance)
  Done --> FirstAccount: Back or Edit
  Done --> Preferences: Edit
  Done --> Done: Finish failed (error, retry)
  Done --> Completed: Finish succeeded
  Completed --> [*]: draft cleared, dashboard
```

**Wallet balance sign** (`stateDiagram-v2`, AC-35, AC-41, AC-42; the state is derived from the balance, not stored):

```mermaid
stateDiagram-v2
  [*] --> NonNegative: created with zero or positive balance
  [*] --> Negative: created with negative balance / turned_negative, source onboarding
  NonNegative --> Negative: change makes it negative / turned_negative, source after_onboarding
  Negative --> Negative: still negative / no event
  NonNegative --> NonNegative: still zero or positive / no event
  Negative --> NonNegative: change brings it to zero or positive / recovered
```

### 4.7 Documentation updates

| Document | Change | Phase |
|---|---|---|
| `docs/DOMAIN.md` | default currency: one of the seven supported currencies, `BRL` by default, a setting that never converts money; minor-unit digits per currency (`JPY` none); the default wallet (a bank account, per user and workspace); negative balances allowed and the balance events | 1 (currency), 5 (default wallet, events) |
| `docs/CONVENTIONS.md` | "Supported currencies: the seven in `src/lib/money/currencies.ts`"; format with the currency's minor digits; locale from `resolveLocale`; dictionaries and the parity rule (BR-15) | 1, 3 |
| `docs/DESIGN_SYSTEM.md` | rule 7: currencies from `src/lib/money/currencies.ts`; every string from the dictionaries | 1, 3 |
| `docs/design-system/patterns/wizard.md` | onboarding steps as in this ADR (language and currency, required first account, done) | 4 |
| `docs/ARCHITECTURE.md` | section 1: `src/i18n/`, `src/server/i18n/`, `src/lib/money/`, `src/lib/i18n/`; section 3: `user-settings` at L0 (and in `scripts/feature-levels.cjs`) | 3 |
| Feature READMEs | `workspaces` (default currency, permission), `user-settings` (new), `onboarding` (flow, draft), `wallets` (default wallet, events) | each phase |

The v0 handoff is a design record and is not edited; the SPEC-002 design, when written, replaces its onboarding section.

## 5. Security and audit plan

### 5.1 Threat model (STRIDE)

| ID | Threat | Vector | Mitigation | Test that proves it |
|---|---|---|---|---|
| T-1 | Elevation of privilege (BR-5, AC-9) | a viewer calls `updateDefaultCurrencyAction`, or updates `workspaces` through PostgREST | `requirePermission(workspace:settings)` in the service; RLS update policy `has_role(owner, admin)` | `actions.int.test.ts` AC-9; pgTAP viewer update affects 0 rows; P-2, P-3 |
| T-2 | Tampering, cross-tenant (BR-6, AC-12) | user of workspace A sends workspace B's id in the payload, or updates B's row through PostgREST | strict schema rejects extra keys; service uses `ctx.workspaceId`; RLS policy needs a role in B | `actions.int.test.ts` AC-12; pgTAP; P-1 |
| T-3 | Tampering, other columns | `authenticated` updates `workspaces.name` or `id` through PostgREST using the new policy | column grant on `default_currency` only | pgTAP: update of `name` is `permission denied`; P-4 |
| T-4 | Tampering, invalid value (BR-1, BR-7) | `xyz`, `usd`, empty, very long text, SQL in `currency` | Zod enum; `currency_code` domain in the database | `schemas.test.ts`; pgTAP domain rejects; P-5 |
| T-5 | Spoofing (AC-13) | call the actions without a session or with a signed-out token | `getSession` first in every action (ADR-0001) | `actions.int.test.ts` AC-13; P-6 |
| T-6 | Information disclosure, settings of others (BR-16) | user B selects or updates A's `user_settings` through PostgREST | RLS `user_id = auth.uid()` on every command | pgTAP B vs A; P-7 |
| T-7 | Tampering, onboarding completion | user updates `onboarding_complete_at` directly to skip onboarding | no column grant; only `mark_onboarding_complete()` (needs a membership) writes it; the guard uses membership anyway | pgTAP `permission denied`; `service.int.test.ts`; P-8 |
| T-8 | Tampering, draft cookie | edited `of_onboarding` with a foreign `workspaceId`, a huge or fractional balance, step `done` without an account, an extra `scope: family` | the draft never carries ids; Zod on every read; full re-validation at finish; `onboarding_incomplete` without step 2 | `rules.test.ts`, `actions.int.test.ts` AC-24; P-9 |
| T-9 | Tampering, race on finish (AC-4) | double click or two tabs submit Finish | one transaction; `create_workspace` advisory lock and idempotency; the wallet is created only when `created = true` | `service.int.test.ts` parallel finish; P-10 |
| T-10 | Tampering, partial state (BR-9, AC-21) | failure between workspace and wallet creation | one `withUserDb` transaction | `service.int.test.ts` failure injected after the workspace insert |
| T-11 | Elevation, default wallet (AC-38) | set a credit card, an investment, a wallet of another workspace or a random uuid as default; through the action and through PostgREST | composite FK `(wallet_id, workspace_id, kind)` with `kind = 'bank_account'`; RLS with `is_member` and `can_see_wallet` | pgTAP; `service.int.test.ts` AC-38; P-11 |
| T-12 | Information disclosure, another member's individual wallet | set another member's individual bank account as own default | `can_see_wallet(wallet_id)` in the write policy | pgTAP (two members, when the wallets ADR has members with scope); P-11 |
| T-13 | Spoofing, forged events (BR-18) | a client tries to emit `wallets/balance.turned_negative` | events are sent only server-side through `sendEvent`; no action accepts an event; `workspaceId` comes from `ctx` | code review; `events.test.ts` payload schema; P-12 |
| T-14 | Information disclosure, events | names, institution or user data in an event payload sent to Inngest | payload schema allowlist (ids, currency, amount, source, time) | `events.test.ts` rejects extra keys |
| T-15 | Repudiation, duplicates (AC-35) | retried finish or retried send emits two events | deterministic event `id`; emit only when `created = true` | `service.int.test.ts` AC-35 with the fake jobs layer |
| T-16 | Tampering, locale (AC-32) | `fr-FR`, `pt`, script tags or very long strings in `updateLocaleAction`, the `of_locale` cookie or `Accept-Language` | Zod enum; domain `locale_code`; `resolveLocale` ignores invalid values; header parsing bounded | `schemas.test.ts`, `resolve.test.ts`, pgTAP; P-13 |
| T-17 | Information disclosure, PII in telemetry | account name or institution from step 2, or the draft cookie, logged on a validation failure | log only field keys and error codes; redaction backstop (ADR-0002) | `telemetry.int.test.ts`; P-14 |
| T-18 | Elevation, definer functions | `search_path` hijack in `create_workspace` or `mark_onboarding_complete` | `set search_path = ''`, qualified names, `execute` only for `authenticated` | pgTAP `proconfig`; `supabase db lint` |
| T-19 | Tampering, open redirect | a `next` or return path added to onboarding redirects | onboarding always redirects to `/`; no user-supplied target | `actions.int.test.ts` |
| T-20 | Denial of service | very long inputs in step 2, oversized cookie | max lengths in Zod (80 chars, 32 chars for the balance text); cookie size checked before parse | `schemas.test.ts` |

### 5.2 Data and privacy

- **New personal or financial data:** `user_settings.preferred_locale` and `onboarding_complete_at` (not sensitive; deleted with the user by `on delete cascade`). `workspaces.default_currency` (not personal). `default_wallets` (ids only; deleted with the user or the wallet). The first account's name, institution and opening balance are financial data stored by the wallets feature (its ADR sets retention). Before finish they exist only in the `of_onboarding` cookie on the user's device: `httpOnly`, path `/onboarding`, session-only, cleared on finish and sign-out, never logged.
- **Third parties:** none new. Inngest receives the balance events (ids, currency, amount, source, time); no names or institutions. They are not forwarded anywhere (BR-18).
- **New secrets:** none. Cookies are not signed because they carry no authority; everything is re-validated.

### 5.3 Review focus

- R-1 · `completeOnboarding`: one transaction for every write, the wallet only when `created = true`, events only after commit, the draft re-validated, no id from the cookie.
- R-2 · the `workspaces` update policy and column grant: no other column becomes writable, `with check` matches `using`, and the service still filters by `ctx.workspaceId`.
- R-3 · `user_settings` grants: `update (preferred_locale)` only; `mark_onboarding_complete` is definer with `search_path = ''` and requires a membership.
- R-4 · `parseMoneyInput`: no `Number`/`parseFloat` on money, digits per currency, sign handling, upper bound, locale separators (`1.234,56` vs `1,234.56`) and ambiguous input (`1,234` in `pt-BR`).
- R-5 · `resolveLocale` and `negotiateLocale`: invalid cookie and header values ignored, never an exception; the saved locale wins.
- R-6 · the guards: `(app)` layout and onboarding layout redirects; no page under `(app)` renders for a user without a membership.
- R-7 · `default_wallets` composite FK and RLS (Phase 5), and the error mapping to `wallet_not_eligible` without revealing whether a foreign wallet exists.
- R-8 · event payloads and logs: ids, codes and amounts only.
- R-9 · dictionaries: no user data interpolated as HTML; `pt-BR` complete.

### 5.4 Security review checklist (static)

- S-1 · `workspaces`: one new `update` policy (owner, admin), `grant update (default_currency)` only; still no insert or delete for `authenticated`.
- S-2 · `user_settings`: RLS enabled; `select`, `insert`, `update` with `user_id = auth.uid()`; no `delete` policy; grants as in 4.1; nothing for `anon`.
- S-3 · `default_wallets` (Phase 5): RLS enabled for all four commands; composite FK present; `kind` check.
- S-4 · Every new action calls `getSession` (and `getCtx` where a workspace is needed) before parsing input, uses a strict Zod schema, and returns `Result`.
- S-5 · No action, schema or cookie accepts `workspaceId`, `userId`, `role` or `memberId`.
- S-6 · `create_workspace` and `mark_onboarding_complete`: `security definer`, `set search_path = ''`, qualified names, `execute` revoked from `public` and `anon`.
- S-7 · Cookies `of_onboarding` and `of_locale`: `httpOnly` (onboarding), `SameSite=Lax`, `Secure` outside localhost, path scoped, no `Max-Age` on the draft.
- S-8 · No `console.*`; log calls in the new code have no `name`, `institution` or free text in `data` or `message`.
- S-9 · Event schemas are strict and contain no names or institutions; events are sent only from `wallets` server code.
- S-10 · `user_metadata` is never read for the locale or anything else in the new code.

### 5.5 Pentest scenarios (dynamic)

Run against localhost (`supabase start` + `pnpm dev`) or a preview. Users: A (owner of workspace A), A2 (admin in A), V (viewer in A), B (owner of workspace B), N (signed in, no workspace).

| ID | Surface | Attack | Expected result |
|---|---|---|---|
| P-1 | `updateDefaultCurrencyAction` | B's session with `{ currency: "USD", workspaceId: "<A>" }` | `invalid_input` (extra key); A unchanged |
| P-2 | `updateDefaultCurrencyAction` | V's session, `{ currency: "USD" }` | `forbidden`; A unchanged |
| P-3 | PostgREST `PATCH /rest/v1/workspaces?id=eq.<A>` | V's JWT and B's JWT, `default_currency=USD` | 0 rows changed for both |
| P-4 | PostgREST `PATCH /rest/v1/workspaces` | A's JWT, `name=x` or `id=<new>` | permission denied |
| P-5 | action and PostgREST | `currency` = `usd`, `XYZ`, `""`, 10 KB string, `'; drop table` | `invalid_input` or check violation; nothing changed |
| P-6 | every new action | no cookie, expired token, token after sign-out | `unauthenticated`; nothing changed |
| P-7 | PostgREST `/rest/v1/user_settings` | B's JWT: select, update and insert A's row; anon select | empty result, 0 rows, denied |
| P-8 | PostgREST `PATCH /rest/v1/user_settings` | N's JWT sets `onboarding_complete_at=now()` then opens `/` | permission denied; still redirected to `/onboarding` |
| P-9 | `of_onboarding` cookie | step `done` without an account; balance `1e309`, `12.345` for USD, `1.5` for JPY; `workspaceId` and `scope: family` keys; 8 KB cookie | treated as empty or rejected; finish returns `onboarding_incomplete` or `invalid_input`; nothing created |
| P-10 | `completeOnboardingAction` | 20 parallel calls as N | one workspace, one wallet, one default wallet, at most one negative-balance event |
| P-11 | `setDefaultWalletAction` and PostgREST `/rest/v1/default_wallets` | A sets B's bank account, A's credit card, A's investment, V's individual bank account, a random uuid | `wallet_not_eligible` or denied; default unchanged |
| P-12 | Inngest dev server and app routes | look for any route or action that accepts an event name or payload from the client | none exists |
| P-13 | `updateLocaleAction`, `of_locale` cookie, `Accept-Language` | `fr-FR`, `pt`, `<script>`, 10 KB header | rejected or ignored; page renders in a supported locale; no error page |
| P-14 | logs during onboarding | submit step 2 with an account name like an email and a 16-digit institution, force validation and finish errors | no name, institution, email or digit run in logs |
| P-15 | `/onboarding` | A (has a workspace) opens it and posts the step and finish actions | redirected to `/`; actions return an error; nothing created |
| P-16 | any `(app)` page | N opens `/`, `/wallets`, `/settings` | redirected to `/onboarding` at step 1 |

## 6. Implementation plan

Owners: `qa` (red tests), `backend`, `frontend`, `observability`, `staff`. No `mcp` to-dos (section 4.4). Each phase depends on ADR-0001's matching work being merged on `main` (or in the feature branch through a rebase on `main`).

### Delivery

- **Mode:** feature PR + small PRs
- **Feature branch:** `feat/spec-002-workspace-default-currency` (feature PR #14)
- Every small PR keeps its red-test commit before its implementation commit and is based on the feature branch (or on the lower small PR it depends on).
- **External gates:** Phases 1 and 2 need ADR-0001 Phases 1 to 3 merged on `main`. Phase 3 needs ADR-0001 Phase 3 (`/auth/callback`). Phase 5 needs the wallets ADR `Accepted` and its schema and `createWallet` merged.

| Small PR | Phase | Scope | Depends on | Estimated size |
|---|---|---|---|---|
| `feat/spec-002-workspace-default-currency-p1-money` | 1 | `src/lib/money` (currencies, digits, `formatMoney`, `parseMoneyInput`), tests; `docs/DOMAIN.md`, `docs/CONVENTIONS.md`, `docs/DESIGN_SYSTEM.md` currency lines | none | ~350 lines |
| `feat/spec-002-workspace-default-currency-p1-schema` | 1 | currency domain, `workspaces.default_currency`, new `create_workspace`, Drizzle, pgTAP, constant-vs-domain test | `-p1-money`, ADR-0001 p1 | ~250 lines |
| `feat/spec-002-workspace-default-currency-p1-service` | 1 | `createWorkspaceSchema` currency, `createWorkspace` currency, `Ctx.defaultCurrency`, `getWorkspaceSettings`, README, logs | `-p1-schema`, ADR-0001 p3 | ~250 lines |
| `feat/spec-002-workspace-default-currency-p2-currency-update` | 2 | update policy and column grant, `workspace:settings`, `updateDefaultCurrency` service and action, tests, signals | `-p1-service` | ~350 lines |
| `feat/spec-002-workspace-default-currency-p3-i18n` | 3 | `src/lib/i18n`, `src/server/i18n`, dictionaries (`common`), `<html lang>`, parity test, ARCHITECTURE and CONVENTIONS rows | `-p1-money` | ~350 lines |
| `feat/spec-002-workspace-default-currency-p3-settings-schema` | 3 | locale domain, `user_settings`, backfill, `mark_onboarding_complete`, Drizzle, pgTAP | `-p1-schema` | ~250 lines |
| `feat/spec-002-workspace-default-currency-p3-settings-service` | 3 | `user-settings` feature (README, level L0), `ensureUserSettings`, `getUserSettings`, `updateLocale` and action, callback wiring, signals | `-p3-i18n`, `-p3-settings-schema` | ~350 lines |
| `feat/spec-002-workspace-default-currency-p4-e2e-tooling` | 4 | Playwright, Testing Library, jsdom, axe; `pnpm e2e`; Vitest component project; CI job; seed helpers | none | ~200 lines (lockfile excluded) |
| `feat/spec-002-workspace-default-currency-p4-flow` | 4 | onboarding schemas, draft rules and cookie, step actions, guards in `(app)` and onboarding layouts, removal of `createWorkspaceAction` | `-p3-settings-service`, `-p2-currency-update` | ~350 lines |
| `feat/spec-002-workspace-default-currency-p4-ui` | 4 | step components, progress, dictionaries (`onboarding` en-US and pt-BR), shadcn components, component tests, wizard pattern doc | `-p4-flow`, `-p4-e2e-tooling` | ~400 lines |
| `feat/spec-002-workspace-default-currency-p4-finish` | 4 | `completeOnboarding` (workspace and settings in one transaction), done step error and retry, E2E, signals | `-p4-ui` | ~300 lines |
| `feat/spec-002-workspace-default-currency-p5-default-wallet` | 5 | `default_wallets`, RLS, pgTAP, `setDefaultWallet`, `getDefaultWallet`, `resolvePaymentSourceWallet`, action | wallets ADR schema | ~350 lines |
| `feat/spec-002-workspace-default-currency-p5-balance-events` | 5 | `events.ts`, `balanceTransition`, `emitBalanceTransition`, `JobEvent.id`, registry | wallets ADR schema | ~300 lines |
| `feat/spec-002-workspace-default-currency-p5-first-wallet` | 5 | finish creates the wallet and default in the same transaction, emits the onboarding event, AC-7 with wallets, E2E, DOMAIN update | `-p5-default-wallet`, `-p5-balance-events`, `-p4-finish` | ~350 lines |
| `feat/spec-002-workspace-default-currency-p6-observability` | 6 | dashboard, alerts and runbook in `docs/observability/onboarding.md`, product metric queries | `-p5-first-wallet` | ~200 lines |

### Phase 1 · Supported currencies and the workspace default currency

Goal: every workspace has a valid default currency, chosen at creation or `BRL`, and the context carries it. Covers: AC-1, AC-2, AC-3, AC-4, AC-11, BR-1, BR-2, BR-3 (the setting never touches amounts), BR-4a, BR-7.

- [ ] `qa` · red tests for AC-1 to AC-4, AC-11, BR-1, BR-2, BR-4a, BR-7 (section 7, phase 1)
- [ ] `backend` · `src/lib/money/currencies.ts`, `format.ts`, `parse.ts` with JSDoc
- [ ] `backend` · migrations `currency_domain` and `workspace_default_currency` (column, new `create_workspace`, old one dropped, grants)
- [ ] `backend` · `src/db/schema/workspaces.ts` `defaultCurrency`; drift test green
- [ ] `backend` · `createWorkspaceSchema` with optional `currency`; `createWorkspace` passes it; `getCtx` returns `defaultCurrency`; `getWorkspaceSettings`
- [ ] `observability` · `workspaces.workspace.created` gains `currency` (a code, not PII); `workspaces_created_total{currency}`
- [ ] `staff` · `docs/DOMAIN.md`, `docs/CONVENTIONS.md`, `docs/DESIGN_SYSTEM.md` currency lines; `workspaces` README; small PRs `-p1-money`, `-p1-schema`, `-p1-service` opened, reviewed and merged

### Phase 2 · Changing the default currency

Goal: owners and admins change the default currency; viewers read it; nothing else changes. Covers: AC-5, AC-6, AC-7 (no other data touched; repeated with wallets in Phase 5), AC-8, AC-9, AC-10, AC-12, AC-13, BR-4, BR-5, BR-6, BR-8.

- [ ] `qa` · red tests for AC-5 to AC-10, AC-12, AC-13, BR-4, BR-5, BR-6, BR-8
- [ ] `backend` · migration `workspace_settings_update` (column grant, policy, `updated_at`)
- [ ] `backend` · `workspace:settings` in `rules.ts` and the permission table test
- [ ] `backend` · `updateDefaultCurrencySchema`, `updateDefaultCurrency` service, `updateDefaultCurrencyAction`
- [ ] `observability` · `info` `workspaces.default_currency.changed` (`workspaceId`, `from`, `to`, `role`), `warn` rejection with `code`; span `workspaces.update_default_currency`; `workspace_currency_update_total{outcome}`
- [ ] `staff` · `workspaces` README (permission, currency change); small PR `-p2-currency-update` opened, reviewed and merged

### Phase 3 · Locale, internationalization and user settings

Goal: every user has a settings row; the app renders in the user's locale with correct number and date formats; the user can change it. Covers: AC-29, AC-30, AC-31, AC-32, AC-33, AC-40, BR-12, BR-13, BR-14, BR-15, BR-16 (locale and onboarding completion).

- [ ] `frontend` · read the Next.js 16 internationalization guide in `node_modules/next/dist/docs/` and confirm decision 8 still fits; a difference is a deviation (stop and ask)
- [ ] `qa` · red tests for AC-29 to AC-33, AC-40, BR-12 to BR-16
- [ ] `frontend` · `src/lib/i18n` (`locales`, `negotiateLocale`, `resolveLocale`, `formatDate`, `createTranslator`), `src/server/i18n` (`getRequestLocale`, `getDictionary`), dictionaries `common` in both locales, `<html lang>` in the root layout
- [ ] `backend` · migration `user_settings` (domain, table, backfill, RLS, grants, `mark_onboarding_complete`); `src/db/schema/user-settings.ts`
- [ ] `backend` · feature `user-settings` (README, level L0 in `scripts/feature-levels.cjs` and `docs/ARCHITECTURE.md`): schemas, `queries.ts`, `service.ts` (`ensureUserSettings`, `getUserSettings`, `updateLocale`, `saveOnboardingResult`), `updateLocaleAction`, `index.ts`
- [ ] `backend` · `/auth/callback` calls `ensureUserSettings`
- [ ] `observability` · `info` `user_settings.locale.changed` (`userId`, `from`, `to`), `user_settings.settings.created` (new rows only); `user_settings_locale_update_total{outcome}`
- [ ] `staff` · `docs/ARCHITECTURE.md` rows (section 4.7), `docs/CONVENTIONS.md` and `docs/DESIGN_SYSTEM.md` locale lines; small PRs `-p3-i18n`, `-p3-settings-schema`, `-p3-settings-service` opened, reviewed and merged

### Phase 4 · Onboarding flow (without the first wallet)

Goal: a new user is guided through the three steps on a 360px phone, in their language, with resume; Finish creates the workspace with the chosen currency and saves the locale and completion in one transaction. The first account is collected and validated but stored only in Phase 5; the feature PR is not merged before Phase 5, so `main` never has a flow without the wallet. Covers: AC-17, AC-18, AC-19, AC-20 (workspace, owner, locale, completion, dashboard), AC-21, AC-22, AC-24, AC-25, AC-26, AC-27, AC-28, BR-9, BR-10.

- [ ] `staff` · tooling: Playwright with a 360x800 project, `@axe-core/playwright`, Testing Library, jsdom, a Vitest component project, `pnpm e2e`, CI job with `supabase start`
- [ ] `qa` · red tests for AC-17 to AC-22, AC-24 to AC-28, BR-9, BR-10 (rules, actions, components per state, E2E)
- [ ] `backend` · onboarding `schemas.ts` (step schemas, draft), `rules.ts` (`readDraft`, `advanceDraft`), draft cookie helpers, `saveOnboardingStepAction`, `goBackOnboardingStepAction`
- [ ] `backend` · `completeOnboarding` and `completeOnboardingAction` (one transaction; transaction-bound session passed to `workspaces` and `user-settings`); `signOutAction` clears the draft
- [ ] `backend` · remove ADR-0001's `createWorkspaceAction` and its tests (replaced by `completeOnboardingAction`)
- [ ] `frontend` · guards in `src/app/(app)/layout.tsx` and `src/app/onboarding/layout.tsx`; `page.tsx`, `loading.tsx`, `error.tsx`
- [ ] `frontend` · `OnboardingProgress`, `PreferencesStep`, `FirstAccountStep`, `DoneStep`, footer; shadcn components in 4.5; dictionaries `onboarding` and `errors` in both locales; mobile first, keyboard and screen reader per 4.5
- [ ] `observability` · `info` `onboarding.step.completed` (`step`), `onboarding.flow.completed` (`userId`, `workspaceId`, `currency`, `locale`, `secondsSinceFirstSignIn`), `error` `onboarding.flow.failed` (`code`); spans `onboarding.complete`; metrics `onboarding_step_total{step}`, `onboarding_complete_total{outcome}`, duration; Web Vitals on `/onboarding`
- [ ] `staff` · `onboarding` README, `docs/design-system/patterns/wizard.md`; small PRs `-p4-e2e-tooling`, `-p4-flow`, `-p4-ui`, `-p4-finish` opened, reviewed and merged

### Phase 5 · First wallet, default wallet and balance events (after the wallets ADR)

Goal: finishing onboarding also creates the first bank account in the default currency, makes it the default wallet and emits the negative-balance event when needed; users can change their default wallet; later balance changes have one function to emit the events. Covers: AC-7 (with wallets), AC-20 (complete), AC-23, AC-34, AC-35, AC-36, AC-37, AC-38, AC-39, AC-41, AC-42, BR-3 (wallets keep their currency), BR-11, BR-16 (default wallet), BR-17, BR-18, BR-19.

- [ ] `staff` · gate: the wallets ADR is `Accepted` and its schema and `createWallet` are merged; confirm the names in 4.1 (`wallets`, `kind`, `currency`, opening balance) match it; a mismatch is a deviation (stop and ask)
- [ ] `qa` · red tests for AC-7, AC-20, AC-23, AC-34 to AC-39, AC-41, AC-42, BR-3, BR-11, BR-16, BR-17 to BR-19
- [ ] `backend` · migration `default_wallets` (composite key, RLS); `src/db/schema/wallets.ts` addition
- [ ] `backend` · `wallets` `setDefaultWallet`, `getDefaultWallet`, `resolvePaymentSourceWallet`, `setDefaultWalletAction`
- [ ] `backend` · `wallets/events.ts`, `rules.ts` `balanceTransition`, `emitBalanceTransition`; `JobEvent.id` in `@/lib/jobs` with its test; events registered in `src/server/inngest/registry.ts`
- [ ] `backend` · `completeOnboarding` creates the wallet (`createWallet` with `ctx.defaultCurrency`, bank account, individual scope) and the default wallet in the same transaction, only when the workspace was created; emits the onboarding event after commit
- [ ] `frontend` · done step summary shows the account; no other UI change (Settings has its own design)
- [ ] `observability` · `info` `wallets.default_wallet.changed` (`userId`, `workspaceId`, `walletId`), `info` `wallets.balance.turned_negative` and `wallets.balance.recovered` (`workspaceId`, `walletId`, `currency`, `balanceMinor`, `source`); `wallet_balance_transition_total{transition,source}`; `error` on `job_send_failed`
- [ ] `staff` · `docs/DOMAIN.md` (default wallet, negative balances, events); `wallets` README (events contract for the transactions ADR); small PRs `-p5-default-wallet`, `-p5-balance-events`, `-p5-first-wallet` opened, reviewed and merged

### Phase 6 · Dashboard, alerts and product metrics

Goal: the spec's success metrics are measurable and the failure modes alert. Covers: section 8 (8.2 to 8.4).

- [ ] `qa` · red tests: `telemetry.int.test.ts` per feature proves every 8.1 event is emitted with allowlisted fields only
- [ ] `observability` · `docs/observability/onboarding.md`: dashboard panels, alert rules with thresholds, runbooks, and the queries for 8.2
- [ ] `staff` · small PR `-p6-observability` opened, reviewed and merged

### Final phase · Verification

- [ ] `staff` · every to-do above checked; no deviation from this ADR; section 4.6 diagrams match the implemented behavior
- [ ] `staff` · `pnpm check`, `pnpm test`, `pnpm test:db`, `pnpm e2e`, `pnpm build` green
- [ ] `auditor` · review, security and pentest against section 5: zero open Blocking, Critical or High findings
- [ ] `staff` · feature PR body completed and marked ready for review

## 7. Test plan (TDD)

Levels: unit (Vitest, pure), int (Vitest with local Supabase, real database and Auth; the jobs and logger layers replaced by their fakes), db (pgTAP), component (Vitest + Testing Library + jsdom), e2e (Playwright, 360x800 and 1280x800, seeded users). Test names carry the spec id (`it("AC-2: ...")`).

| Phase | AC / BR | Level | Test file | Scenario | Status |
|---|---|---|---|---|---|
| 1 | BR-7 | unit | `src/lib/money/currencies.test.ts` | `BR-7: SUPPORTED_CURRENCIES is exactly USD, EUR, BRL, GBP, JPY, CAD, AUD; currencySchema rejects lower case, empty and others` | red |
| 1 | BR-4a | unit | `src/lib/money/currencies.test.ts` | `BR-4a: minor digits are 0 for JPY and 2 for the others` | red |
| 1 | BR-4a | unit | `src/lib/money/format.test.ts` | `BR-4a: formatMoney(1234n, "JPY") has no decimals; 123456n USD has two; large bigint keeps every digit` | red |
| 1 | BR-4a, BR-11 | unit | `src/lib/money/parse.test.ts` | `parseMoneyInput: "1.234,56" pt-BR and "1,234.56" en-US give 123456n; "-250.00" gives -25000n; "12.345" USD and "1.5" JPY rejected; letters, empty and above the bound rejected; no float used` | red |
| 1 | BR-7 | int | `src/features/workspaces/currency-storage.int.test.ts` | `BR-7: the currency_code domain accepts exactly SUPPORTED_CURRENCIES` | red |
| 1 | BR-1 | db | `supabase/tests/workspaces_default_currency.test.sql` | `default_currency` is not null; values outside the list and lower case are rejected | red |
| 1 | BR-2 | db | `supabase/tests/workspaces_default_currency.test.sql` | a workspace inserted before the migration (fixture) has `BRL` after it; `create_workspace(name)` without currency gives `BRL` | red |
| 1 | AC-1 | int | `src/features/workspaces/service.int.test.ts` | `AC-1: createWorkspace with USD creates the workspace with USD` | red |
| 1 | AC-2 | int | `src/features/workspaces/service.int.test.ts` | `AC-2: createWorkspace without currency creates it with BRL` | red |
| 1 | AC-3 | unit | `src/features/workspaces/schemas.test.ts` | `AC-3: createWorkspaceSchema rejects XYZ, usd and empty currency` | red |
| 1 | AC-3 | int | `src/features/workspaces/service.int.test.ts` | `AC-3: an unsupported currency returns invalid_input and no workspace exists` | red |
| 1 | AC-4 | int | `src/features/workspaces/service.int.test.ts` | `AC-4: a repeated creation with BRL after USD keeps one workspace with USD` (sequential and parallel) | red |
| 1 | AC-11 | int | `src/features/workspaces/ctx.int.test.ts` | `AC-11: getCtx includes the workspace default currency` | red |
| 1 | BR-3 | db | `supabase/tests/workspaces_default_currency.test.sql` | no trigger or rule on `workspaces` writes another table | red |
| 1 | drift | int | `src/db/schema/workspaces.int.test.ts` | Drizzle `defaultCurrency` matches the column and domain | red |
| 2 | AC-5 | int | `src/features/workspaces/actions.int.test.ts` | `AC-5: the owner changes BRL to USD and the next getCtx and getWorkspaceSettings return USD` | red |
| 2 | AC-6 | int | `src/features/workspaces/actions.int.test.ts` | `AC-6: an admin changes BRL to USD` | red |
| 2 | AC-7 | db | `supabase/tests/workspaces_default_currency.test.sql` | `AC-7: changing default_currency writes only that column of that row` (row snapshot of every other public table unchanged) | red |
| 2 | AC-8 | int | `src/features/workspaces/actions.int.test.ts` | `AC-8: an unsupported currency returns invalid_input and the currency stays BRL` | red |
| 2 | AC-9 | int | `src/features/workspaces/actions.int.test.ts` | `AC-9: a viewer gets forbidden and the currency stays BRL` | red |
| 2 | AC-9, BR-5 | db | `supabase/tests/workspaces_default_currency.test.sql` | viewer update affects 0 rows; owner and admin update 1 row; `name` update is permission denied | red |
| 2 | AC-10 | int | `src/features/workspaces/service.int.test.ts` | `AC-10: a viewer reads the default currency` | red |
| 2 | AC-12, BR-6 | int | `src/features/workspaces/actions.int.test.ts` | `AC-12: a payload with workspace B's id is rejected and B is never changed; only ctx.workspaceId is updated` | red |
| 2 | AC-12 | db | `supabase/tests/workspaces_default_currency.test.sql` | B's owner cannot update A's row | red |
| 2 | AC-13 | int | `src/features/workspaces/actions.int.test.ts` | `AC-13: without a session the action returns unauthenticated` | red |
| 2 | BR-4 | int | `src/features/workspaces/actions.int.test.ts` | `BR-4: setting the same currency succeeds with no change; the result is always a supported currency under concurrent changes` | red |
| 2 | BR-5 | unit | `src/features/workspaces/rules.test.ts` | `BR-5: workspace:settings is granted to owner and admin, not viewer` | red |
| 2 | BR-8 | int | `src/features/workspaces/telemetry.int.test.ts` | `BR-8: a change logs workspaces.default_currency.changed with ids, from and to only` | red |
| 3 | BR-12 | unit | `src/lib/i18n/locales.test.ts` | `BR-12: SUPPORTED_LOCALES is en-US and pt-BR; localeSchema rejects others` | red |
| 3 | BR-12 | int | `src/features/user-settings/locale-storage.int.test.ts` | `BR-12: the locale_code domain accepts exactly SUPPORTED_LOCALES` | red |
| 3 | BR-12 | unit | `src/lib/i18n/resolve.test.ts` | `BR-12: resolveLocale returns saved, then cookie, then Accept-Language, then en-US; never empty; invalid values ignored` | red |
| 3 | BR-15 | unit | `src/i18n/dictionaries/dictionaries.test.ts` | `BR-15: pt-BR has every en-US key and no empty value` (plus the `satisfies` typecheck) | red |
| 3 | AC-29 | unit | `src/lib/money/format.test.ts` | `AC-29: 123456n USD reads "US$ 1.234,56" in pt-BR and "$1,234.56" in en-US` | red |
| 3 | AC-30, BR-13 | int | `src/features/user-settings/service.int.test.ts` | `AC-30: two members of one workspace with pt-BR and en-US get their own locale and the same stored values` | red |
| 3 | AC-31 | int | `src/features/user-settings/actions.int.test.ts` | `AC-31: updateLocaleAction saves pt-BR, sets the locale cookie and a new session on another device resolves pt-BR` | red |
| 3 | AC-32 | int | `src/features/user-settings/actions.int.test.ts` | `AC-32: fr-FR returns invalid_input and the locale does not change` | red |
| 3 | AC-32 | db | `supabase/tests/user_settings.test.sql` | the domain rejects `fr-FR` and `pt` | red |
| 3 | AC-33, BR-14 | int | `src/features/user-settings/actions.int.test.ts` | `AC-33: changing the locale leaves the workspace default currency unchanged; a pt-BR user can have a USD workspace` | red |
| 3 | AC-40 | int | `src/app/auth/callback/route.int.test.ts` | `AC-40: first sign-in creates one settings row with no locale, no completion; a second sign-in creates no second row and keeps values` | red |
| 3 | AC-40 | db | `supabase/tests/user_settings.test.sql` | backfill gives every existing user one row; primary key prevents a second | red |
| 3 | BR-16 | db | `supabase/tests/user_settings.test.sql` | user B cannot select, insert or update A's row; `onboarding_complete_at` and `user_id` are not updatable; `mark_onboarding_complete` needs a membership and keeps the first value; `search_path` set | red |
| 3 | BR-16 | int | `src/features/user-settings/service.int.test.ts` | `BR-16: permissions do not depend on settings` (role unchanged when settings change) | red |
| 3 | arch | arch | `tests/architecture/dependency-graph.test.mjs` | `user-settings` (L0) imports no feature; `src/lib/i18n` and `src/lib/money` import no feature or server code | red |
| 4 | AC-17 | int | `src/features/onboarding/guard.int.test.ts` | `AC-17: a user with no workspace is redirected to /onboarding from the app layout` | red |
| 4 | AC-17 | e2e | `e2e/onboarding.spec.ts` | `AC-17: a new user opening /wallets lands on step 1` | red |
| 4 | AC-18 | int | `src/features/onboarding/actions.int.test.ts` | `AC-18: a user with a workspace is redirected to / and the step and finish actions create nothing` | red |
| 4 | AC-19 | unit | `src/features/onboarding/rules.test.ts` | `AC-19: readDraft returns the stored step and values; an invalid cookie gives an empty draft at step 1` | red |
| 4 | AC-19 | e2e | `e2e/onboarding.spec.ts` | `AC-19: reload at step 2 resumes at step 2 with the earlier choices` | red |
| 4 | AC-20 | int | `src/features/onboarding/service.int.test.ts` | `AC-20: completeOnboarding creates the workspace with the chosen currency, the user as owner, saves the locale and onboarding_complete_at` | red |
| 4 | AC-20 | e2e | `e2e/onboarding.spec.ts` | `AC-20: finishing lands on the dashboard` (happy path, 360px) | red |
| 4 | AC-21, BR-9 | int | `src/features/onboarding/service.int.test.ts` | `AC-21: a failure injected after the workspace insert leaves no workspace, no settings change; a retry succeeds` | red |
| 4 | AC-21 | component | `src/features/onboarding/components/done-step.test.tsx` | `AC-21: the error state shows the alert and an enabled Finish to retry; pending disables Finish` | red |
| 4 | AC-22 | e2e | `e2e/onboarding.spec.ts` | `AC-22: at 360px every step has no horizontal scroll, is completed with the keyboard alone and has no axe violations` | red |
| 4 | AC-22 | component | `src/features/onboarding/components/onboarding-progress.test.tsx` | `AC-22: "Step N of 3" is in a polite live region and the current step has aria-current` | red |
| 4 | AC-24 | unit | `src/features/onboarding/rules.test.ts` | `AC-24: advanceDraft cannot reach done without a valid first account` | red |
| 4 | AC-24 | int | `src/features/onboarding/actions.int.test.ts` | `AC-24: completeOnboardingAction with no account returns onboarding_incomplete and creates nothing` | red |
| 4 | AC-24 | component | `src/features/onboarding/components/first-account-step.test.tsx` | `AC-24: there is no skip control` | red |
| 4 | AC-25 | unit | `src/features/onboarding/schemas.test.ts` | `AC-25: empty name, empty institution and invalid balance give field error keys` | red |
| 4 | AC-25 | component | `src/features/onboarding/components/first-account-step.test.tsx` | `AC-25: errors show under each field and focus moves to the first invalid one` | red |
| 4 | AC-25 | e2e | `e2e/onboarding.spec.ts` | `AC-25: Continue with an empty name stays on step 2` (error path) | red |
| 4 | AC-26 | int | `src/features/onboarding/page.int.test.ts` | `AC-26: Accept-Language pt-BR pre-selects Português (Brasil) and renders step 1 in Portuguese` | red |
| 4 | AC-27 | int | `src/features/onboarding/page.int.test.ts` | `AC-27: Accept-Language fr-FR or missing pre-selects English (United States)` | red |
| 4 | AC-28 | e2e | `e2e/onboarding.spec.ts` | `AC-28: picking Português switches the step text at once; after finish user_settings.preferred_locale is pt-BR` | red |
| 4 | BR-10 | int | `src/features/onboarding/service.int.test.ts` | `BR-10: a second completeOnboarding returns the existing workspace and changes nothing` | red |
| 4 | T-8 | unit | `src/features/onboarding/rules.test.ts` | tampered cookie (ids, scope, oversized, wrong version) is rejected or emptied | red |
| 4 | arch | int | `src/features/onboarding/actions.int.test.ts` | `createWorkspaceAction` no longer exists; only `completeOnboardingAction` creates a workspace | red |
| 5 | AC-20 | int | `src/features/onboarding/service.int.test.ts` | `AC-20: completeOnboarding also creates the bank account and makes it the default wallet` | red |
| 5 | AC-23 | int | `src/features/onboarding/service.int.test.ts` | `AC-23: the first account is a bank account in the default currency, individual scope, with the opening balance` | red |
| 5 | AC-23 | component | `src/features/onboarding/components/first-account-step.test.tsx` | `AC-23: Family is shown disabled and Only me is selected` | red |
| 5 | AC-34, BR-11 | int | `src/features/onboarding/service.int.test.ts` | `AC-34: an opening balance of -250.00 creates the wallet with -25000; zero is accepted; JPY has no decimals` | red |
| 5 | AC-35 | int | `src/features/onboarding/service.int.test.ts` | `AC-35: a negative opening balance emits exactly one wallets/balance.turned_negative with source onboarding, workspace, wallet, currency and amount; zero and positive emit none; a repeated finish emits none` | red |
| 5 | AC-36 | int | `src/features/wallets/service.int.test.ts` | `AC-36: after onboarding getDefaultWallet returns the first wallet` | red |
| 5 | AC-37 | int | `src/features/wallets/actions.int.test.ts` | `AC-37: choosing the other bank account makes it the default from then on` | red |
| 5 | AC-38 | int | `src/features/wallets/actions.int.test.ts` | `AC-38: a credit card, an investment, a wallet of another workspace and a missing id are rejected with wallet_not_eligible and the default is unchanged` | red |
| 5 | AC-38, BR-17 | db | `supabase/tests/default_wallets.test.sql` | composite key rejects non-bank and cross-workspace wallets; RLS positive and negative per command; deleting the wallet removes the default | red |
| 5 | AC-39 | int | `src/features/wallets/service.int.test.ts` | `AC-39: resolvePaymentSourceWallet returns the chosen bank account, else the default, else default_wallet_required` | red |
| 5 | AC-41 | unit | `src/features/wallets/rules.test.ts` | `AC-41: balanceTransition(0, -1) is turned_negative; (-1, -5) is none` | red |
| 5 | AC-41 | int | `src/features/wallets/service.int.test.ts` | `AC-41: emitBalanceTransition sends one event with source after_onboarding and none while it stays negative` | red |
| 5 | AC-42 | unit | `src/features/wallets/rules.test.ts` | `AC-42: balanceTransition(-1, 0) and (-1, 10) are recovered; (5, 10) is none` | red |
| 5 | AC-42 | int | `src/features/wallets/service.int.test.ts` | `AC-42: emitBalanceTransition sends one wallets/balance.recovered` | red |
| 5 | AC-7, BR-3 | int | `src/features/workspaces/actions.int.test.ts` | `AC-7: after changing BRL to USD the existing BRL wallet keeps its balance and currency; a wallet created afterwards defaults to USD` | red |
| 5 | BR-16 | int | `src/features/wallets/service.int.test.ts` | `BR-16: the default wallet is per user; another member's default is independent` | red |
| 5 | BR-17 | int | `src/features/wallets/service.int.test.ts` | `BR-17: a chosen bank account on a transaction overrides the default (resolvePaymentSourceWallet with chosenWalletId)` | red |
| 5 | BR-18 | unit | `src/features/wallets/events.test.ts` | `BR-18: event schemas are strict, accept ids, currency, amount, source and time only` | red |
| 5 | BR-19 | int | `src/features/wallets/service.int.test.ts` | `BR-19: the onboarding emission and later changes use the same emitBalanceTransition rule` | red |
| 5 | ADR-0002 | unit | `src/lib/jobs/layer.test.ts` | `JobEvent.id` is passed to the client; omitted when absent | red |
| 5 | AC-20, AC-23 | e2e | `e2e/onboarding.spec.ts` | `AC-20: finishing creates the account, shown in the done summary, and lands on the dashboard` | red |
| 6 | section 8 | int | `src/features/onboarding/telemetry.int.test.ts` | every onboarding event in 8.1 is emitted with allowlisted fields; a step 2 failure logs field keys only, no name or institution | red |
| 6 | section 8 | int | `src/features/wallets/telemetry.int.test.ts` | balance and default wallet events carry ids, currency and amount only | red |
| 6 | section 8 | int | `src/features/user-settings/telemetry.int.test.ts` | locale and settings events carry ids and codes only | red |

Every AC-1 to AC-13, AC-17 to AC-42 and BR-1 to BR-19 (with BR-4a) appears above. AC-31 (Settings screen) is proven at the action level because the screen is out of scope; the same re-render mechanism is proven end to end by AC-28. `qa` verifies the AC → test name mapping in its coverage checklist until `check:ac-coverage` exists.

## 8. Observability

Logs use `createLogger("<feature>.<layer>")` from `@/server/observability`, with `context`, `action`, `actor` and `message`, ids in `data`. **Allowed fields for this feature:** `userId`, `workspaceId`, `walletId`, `role`, `currency`, `locale`, `from`, `to`, `step`, `code`, `outcome`, `source`, `transition`, `balanceMinor` (with `walletId`), `secondsSinceFirstSignIn`, `durationMs`. **Never:** account name, institution, workspace name, display name, email, the draft cookie, the `Accept-Language` header.

### 8.1 Signals per surface

| Surface | Logs (level · event) | Trace span | Metrics | Errors reported |
|---|---|---|---|---|
| `workspaces.createWorkspace` (extended) | `info` · `workspaces.workspace.created` with `currency` | `workspaces.create_workspace` | `workspaces_created_total{currency}` | creation failures |
| `updateDefaultCurrencyAction` | `info` · `workspaces.default_currency.changed` (`from`, `to`, `role`); `warn` · `workspaces.default_currency.rejected` (`code`) | `workspaces.update_default_currency` | `workspace_currency_update_total{outcome}` (`ok`, `forbidden`, `invalid_input`, `unauthenticated`), duration | server errors only |
| `ensureUserSettings` (callback) | `info` · `user_settings.settings.created` (new rows only) | `user_settings.ensure` | `user_settings_created_total` | database failures |
| `updateLocaleAction` | `info` · `user_settings.locale.changed` (`from`, `to`); `warn` · rejection (`code`) | `user_settings.update_locale` | `user_settings_locale_update_total{outcome}` | server errors only |
| Locale resolution | none (hot path) | none | `locale_resolved_total{source}` (`saved`, `cookie`, `header`, `fallback`), sampled | none |
| Onboarding step actions | `info` · `onboarding.step.completed` (`step`); `warn` · `onboarding.step.invalid` (`step`, field keys) | `onboarding.save_step` | `onboarding_step_total{step,outcome}` | server errors only |
| `completeOnboardingAction` | `info` · `onboarding.flow.completed` (`workspaceId`, `currency`, `locale`, `secondsSinceFirstSignIn`, `openingBalanceSign`); `error` · `onboarding.flow.failed` (`code`) | `onboarding.complete` with child spans per service | `onboarding_complete_total{outcome}`, duration | every failure |
| `setDefaultWalletAction` | `info` · `wallets.default_wallet.changed`; `warn` · rejection (`code`) | `wallets.set_default_wallet` | `default_wallet_update_total{outcome}` | server errors only |
| `emitBalanceTransition` | `info` · `wallets.balance.turned_negative` / `wallets.balance.recovered` (`walletId`, `currency`, `balanceMinor`, `source`); `error` · `wallets.balance.event_failed` (`code`) | `wallets.emit_balance_transition` | `wallet_balance_transition_total{transition,source}`, `wallet_balance_event_failed_total` | send failure |
| Route `/onboarding` | none | none | Web Vitals (LCP, INP, CLS) | client errors |

### 8.2 Product metrics

| Spec goal / metric | Event or query | Properties (no PII) | Where it is computed |
|---|---|---|---|
| New users finish onboarding in the same visit: >= 90% within 1 hour of first sign-in | users with `authentication.signin.completed{hasWorkspace=false}` (ADR-0001) that have `onboarding.flow.completed` within 1 hour, over all users with the first event; cross-check with `onboarding_complete_at - auth.users.created_at` in SQL | `userId`, `secondsSinceFirstSignIn` | log query on the dashboard; weekly SQL on `user_settings` |
| New users end with real data: >= 70% with a bank account within 24 hours | SQL: users whose first `wallets` row of kind `bank_account` is within 24 hours of `auth.users.created_at`. With the required step it equals completion within 24 hours | counts only | SQL panel (Phase 6) |
| Every workspace has a valid default currency: 0 invalid | release gate: pgTAP BR-1 and the constant-vs-domain test; runtime query `select count(*) from workspaces where default_currency is null` (always 0 by constraint) | counts | CI per release; dashboard stat |
| Changing the default never alters money: 0 | release gate: AC-7 tests (db and int) | none | CI per release |
| Only owner and admin change it: 0 successful changes by viewers or other workspaces | release gate: AC-9, AC-12 tests and pentest P-1 to P-3; runtime trend of `workspace_currency_update_total{outcome="forbidden"}` | `outcome` | CI and audit; dashboard trend |
| Step drop-off (supporting) | `onboarding_step_total{step}` funnel | `step` | dashboard |

### 8.3 Alerts

| Alert | Condition (threshold · window) | Severity | Runbook (first thing to check) |
|---|---|---|---|
| Onboarding finish failures | `onboarding_complete_total{outcome="failed"}` above 2% of attempts, at least 5 events, over 15 minutes | high | `onboarding.flow.failed` codes; Postgres errors in `create_workspace`, `mark_onboarding_complete`, `createWallet`; recent migrations |
| Onboarding completion below target | 1-hour completion ratio below 90% over 7 days with at least 20 new users | medium | step funnel for the step that loses users; `/onboarding` client errors and Web Vitals |
| Balance event send failures | `wallet_balance_event_failed_total` > 0 over 1 hour | low | Inngest status and keys; `job.send.failed` logs; events are not retried automatically (section 10) |
| Locale save failures | `user_settings_locale_update_total{outcome="error"}` > 5 over 15 minutes | low | database errors on `user_settings`; grants after a migration |
| Forbidden currency changes spike | `workspace_currency_update_total{outcome="forbidden"}` above 20 over 1 hour | medium | a UI showing the control to viewers, or an attack; check `actor` ids |

### 8.4 Dashboards

"Onboarding and settings" in `docs/observability/onboarding.md`: onboarding funnel by step; completion within 1 hour (ratio and count); finish outcomes and duration p50 and p95; workspaces created by currency; currency changes by outcome; locale distribution and changes; default wallet changes; balance transitions by type and source; event send failures; `/onboarding` Web Vitals.

### 8.5 Privacy checks

- Validation failures log field keys (`name`, `institution` as *keys* listed in an allowlisted `fields` array of codes, not their values); the logger's redaction (ADR-0002) is the backstop.
- The draft cookie, the account name, the institution and `Accept-Language` are never passed to the logger or span attributes.
- `telemetry.int.test.ts` in `onboarding`, `wallets` and `user-settings` (Phase 6, with the per-phase signals tested in each phase) runs the flows with an account name shaped like an email and an institution with a 16-digit number and asserts that neither appears in captured logs or spans.

## 9. Rollout and rollback

- **Rollout:** no feature flag. The feature PR reaches `main` only after Phase 5, so users never see onboarding without the first wallet. Migrations are forward-only and additive: `default_currency` has a default, `user_settings` is new and backfilled, `default_wallets` is new. The `create_workspace` signature change ships in the same release as the code that calls it.
- **Order with ADR-0001:** ADR-0001 Phases 1 to 3 must be merged on `main` before this feature's Phase 1 small PRs can be green; the feature branch is rebased on `main` (merge from `main`) when they land.
- **Rollback:** before launch, revert the feature PR and add a forward migration that drops `default_wallets`, `user_settings`, the update policy and grant, restores `create_workspace(p_name)` and drops `default_currency` and the domains. After users exist, dropping columns loses their choices; a rollback is a new forward migration and a new ADR.
- **Risks carried to the PR:** R-A: Phase 5 waits on the wallets spec and ADR; the names in 4.1 may change there. R-B: a balance event can be lost if sending fails after commit (alerted; no consumer yet). R-C: the draft holds the account name and institution in a cookie on the device for the browser session. R-D: no SPEC-002 design; the UI follows the v0 handoff with the spec's changes. R-E: the Next.js 16 i18n guide was not readable while drafting; Phase 3 starts by checking it. R-F: AC-31 is proven at the action level until the Settings screen exists.

## 10. Consequences

- **Positive:** one place for supported currencies and locales, enforced in TS and in Postgres; features read the default currency from `ctx`; locale is per user and follows them across devices; onboarding is atomic and idempotent; the default wallet is guaranteed by the database to be a bank account of the workspace; one function and one rule for every balance event, ready for the transactions ADR.
- **Negative / debt taken on:** the product's "settings record" is split across `user_settings` and `default_wallets`; ADR-0001 and ADR-0002 are amended rather than superseded; events have no outbox (an outbox is the upgrade path when a consumer needs guaranteed delivery); dictionaries are hand-written modules without a translation tool; Playwright, Testing Library and an i18n setup are new tooling to maintain; the transactions ADR must call `emitBalanceTransition` and `resolvePaymentSourceWallet` (AC-39, AC-41, AC-42 at runtime).

## 11. Work breakdown (optional)

Repo mode: the phases and the Delivery table above are the work breakdown. Linear is not used for this feature.

## Open questions for the approver

1. **Default wallet storage (decision 13).** The spec's note puts `default_wallet` in the settings record. The ADR stores it in `wallets` (`default_wallets`, keyed by user and workspace) because an L0 table cannot reference wallets (L1), and the composite key lets Postgres guarantee "bank account of the same workspace". Accept the split, or prefer one table and an exception to the graph rule?
2. **Amending ADR-0001 and ADR-0002 instead of superseding them** (the `Amends` field, as ADR-0002 did for ADR-0001): `create_workspace(p_name, p_currency)`, `Ctx.defaultCurrency`, the `workspace:settings` permission, a `workspaces` update policy, removing `createWorkspaceAction`, and `JobEvent.id`. Acceptable, or do you want a superseding ADR for ADR-0001?
3. **Phase 4 ships the flow without storing the first account** until Phase 5 (feature PR not merged before Phase 5). Acceptable, or should Phase 4 wait for wallets too?
4. **BR-8 "recorded as a workspace event".** The ADR records it as a structured log event and a metric (no table, no Inngest event). Is a persistent audit row or an Inngest event wanted?
5. **Event names:** `wallets/balance.turned_negative` and `wallets/balance.recovered`, owned by `wallets`, with `balanceMinor` as a string. Agree?
6. **Lost events:** balance events are sent after commit without an outbox, so a send failure loses one (logged and alerted). Acceptable while there is no consumer?
7. **Locale stored as null until chosen** (AC-40), with the effective locale resolved per request so it is never empty where used (BR-12). Agree with this reading of AC-40 and BR-12?
8. **Design.** No SPEC-002 design exists; the UI follows the v0 handoff with the six differences in 4.5. Do you want to run `/write-design SPEC-002` before Phase 4 (mobile artboards, `pt-BR` copy, the seven currency cards)?
9. **Next.js i18n guide.** `node_modules` was not installed and the online guide was not reachable from this session, so decision 8 relies on the published App Router guide as known. `frontend` checks the installed Next.js 16 guide at the start of Phase 3; a difference stops the work for a decision.
10. **Specialists not consulted.** `backend`, `frontend`, `qa` and `observability` could not be called in this session; every section was drafted by `staff`. Should they review the ADR before you accept it?
11. **New dev tooling in Phase 4:** Playwright, `@axe-core/playwright`, Testing Library and jsdom. OK to add?
12. **Spec open questions** still marked open in the spec (seven currencies, events carry the amount, default wallet per user, emails and reports follow locale later): this ADR assumes the spec's stated answers.
