# Architecture · Open Finance

How the code is organized and which rules keep it that way. Coding practices are in [`CONVENTIONS.md`](CONVENTIONS.md); the business model (tenancy, wallets, transactions, money rules) is in [`DOMAIN.md`](DOMAIN.md).

Most rules in this file are enforced by tools (section 7). If you need to break one, change this document and the tool config in the same PR, and say why in the PR.

## 1. Top-level layout

```
src/
  app/                  # Next.js routes and layouts only (thin)
    api/mcp/route.ts    # MCP server endpoint (Streamable HTTP)
    api/inngest/route.ts
  proxy.ts              # Next.js 16 proxy (refreshes the Supabase session)
  features/<feature>/     # one folder per business feature (section 2)
  db/schema/<feature>.ts # Drizzle schema, one file per feature
  server/               # server-only infrastructure, no business rules
    env.ts              # Zod-validated environment
    db/                 # Drizzle client, withUserDb, admin client
    auth/               # getSession: verifies the caller (the Ctx is built by workspaces.getCtx)
    inngest/            # registry.ts (imports each feature's jobs.ts) + function serving
    mcp/                # server + registry.ts (imports each feature's mcp.ts)
    observability/      # logger (pino), tracing and metrics helpers (section 8)
    i18n/               # request locale (cookie, Accept-Language) and dictionary loader
  i18n/dictionaries/    # typed texts per locale (en-us.ts is the shape, pt-br.ts satisfies it)
  components/ui/        # shadcn components (generated; do not edit by hand)
  components/           # shared, domain-free UI (app shell, empty states)
  hooks/                # shared, domain-free client hooks
  lib/                  # utilities (money, dates, Result, errors) and the layers of external tools (section 8)
    money/              # supported currencies, formatMoney, parseMoneyInput (pure, client-safe)
    i18n/               # supported locales, negotiateLocale, resolveLocale, formatDate, createTranslator (pure)
    email/              # Resend layer
    jobs/               # Inngest layer for sending events
    supabase/           # Supabase layer (Auth, Storage, Realtime)
supabase/migrations/    supabase/tests/ (pgTAP)
e2e/                    # Playwright
tests/architecture/     # tests that prove the lint and graph rules work
eslint/                 # local ESLint rules
scripts/                # feature levels, check scripts
docs/
```

`public/`, `.env*` and config files stay at the root.

## 2. Anatomy of a feature

```
src/features/<feature>/
  README.md       # from docs/templates/FEATURE_README.md
  index.ts        # PUBLIC (server): services and types for routes and other features
  client.ts       # PUBLIC (client): components and hooks for routes
  events.ts       # PUBLIC: Zod schemas of the events this feature emits
  mcp.ts          # PUBLIC to the MCP registry only: tool definitions
  jobs.ts         # PUBLIC to the Inngest registry only: functions
  schemas.ts      # Zod contracts; types come from z.infer
  rules.ts        # pure business rules (no I/O)
  service.ts      # use cases: (ctx, input) → Result
  queries.ts      # Drizzle reads/writes on this feature's own tables
  actions.ts      # "use server": auth → parse → service → Result
  components/     # UI
  emails/         # React Email templates
  mcp/            # tool implementations
  jobs/           # Inngest function implementations
```

Leave out files the feature does not need. Tests sit next to the file they test (see `CONVENTIONS.md`).

### Layers inside a feature

```
actions.ts ─┐
mcp/      ──┼──► service.ts ──► queries.ts ──► db (withUserDb, RLS on)
jobs/     ──┘        │
                     └──► rules.ts (pure)
components/ ──► actions.ts (mutations) · data arrives as props from the route
```

- **Entry points** (`actions.ts`, `mcp/`, `jobs/`) are adapters. They authenticate, build `Ctx`, parse input with Zod, call one service and map the `Result`. They hold no business logic.
- **Services** hold all business logic: `(ctx: Ctx, input: T) => Promise<Result<U>>`. They never read cookies or the session themselves, so Server Actions, MCP tools and jobs share the same code.
- **Queries** are the only files that import `drizzle-orm` or `@/db/*`, and they touch only their feature's tables.
- **Rules** are pure and synchronous: money math, period calculation, recurrence expansion. They are the cheapest code to test, so push logic here.

## 3. Feature graph

Features form a directed acyclic graph with levels. A feature may import the **public doors** (`index`, `client`, `events`) of features on a **lower level** only. Same-level and upward imports fail the build.

| Level | Feature | Owns |
|---|---|---|
| L0 | `workspaces` | workspaces, members, roles, invitations |
| L0 | `authentication` | sign-in, sign-out, OAuth callback and consent |
| L0 | `user-settings` | per-user settings: preferred locale, onboarding completion |
| L1 | `wallets` | bank accounts, credit cards, investments, scope |
| L2 | `transactions` | income/outcome, due dates, recurrences, counterpart links |
| L3 | `statements` · `budgets` · `goals` | card/investment statements, budgets, goals |
| L4 | `reports` | report queries and AI reports |
| L5 | `notifications` | emails and reminders |
| L6 | `onboarding` | first-run flow; decides the next step for a signed-in user |

The levels live in [`scripts/feature-levels.cjs`](../scripts/feature-levels.cjs). The dashboard is not a feature: it is a route that composes several features' public doors.

### Rules that keep the graph clean

1. **One public door per audience.** Anything not exported from `index`, `client` or `events` is private, so `budgets/queries.ts` can never be imported from `transactions/*`. `mcp.ts` and `jobs.ts` are imported only by the registries in `src/server`.
2. **Dependencies point down.** A lower feature never imports a higher one, not even for types.
3. **Upward communication uses events.** `transactions` emits `transactions/transaction.created`; `budgets` handles it in its `jobs/`. The emitter does not know who listens.
4. **Each feature owns its tables.** Other features read them through the owner's service, never its queries. Foreign keys point down the graph. The single exception is `reports`, which may run read-only queries across features (documented in its README).
5. **Routes compose.** A page that shows budgets next to transactions imports both public doors; the features don't import each other for UI.
6. **Shared code has no domain.** `lib/`, `hooks/` and `components/` know nothing about features, the server or the database.
7. **No cycles,** even inside a feature.
8. **Adding a feature** means adding its level to `scripts/feature-levels.cjs` and to the table above, plus a README, in the PR that creates the folder. `pnpm check:features` fails otherwise.

## 4. Data access

- **`Ctx`** = `{ userId, workspaceId, memberId, role, db }`, built once per request: `src/server/auth` (`getSession`) verifies the user, then `workspaces.getCtx(session)` reads the membership. `src/server` never imports a feature, so the entry point composes the two. Services receive it. The caller's ids never come from input.
- **RLS is always on for user requests.** `withUserDb(claims, fn)` opens a transaction, runs `set local role authenticated` and sets `request.jwt.claims`, then hands `fn` a Drizzle client. Postgres RLS policies apply even though we use Drizzle. Services also filter by `ctx.workspaceId` (defense in depth).
- **The admin client** (`src/server/db/admin.ts`) bypasses RLS. It may be imported only from `src/features/*/jobs/` and `src/server/inngest/`.
- Policies use `security definer` SQL helpers: `is_member(workspace_id)`, `has_role(workspace_id, roles)`, `can_see_wallet(wallet_id)`. See `DOMAIN.md` for who can see what.

## 5. Entry points

- **Server Actions:** only in `src/features/<f>/actions.ts`. Return `Result`, never throw internal errors to the client.
- **Route Handlers:** only for `api/mcp`, `api/inngest`, webhooks (`api/webhooks/<name>`) and the OAuth return `auth/callback`. The MCP discovery route is `api/mcp/oauth-protected-resource` (RFC 9728 metadata, public, built from configuration only). Its two well-known paths (`/.well-known/oauth-protected-resource` and `/.well-known/oauth-protected-resource/api/mcp`) are rewrites in `next.config.ts`, so no route lives under `.well-known`. Enforced by `open-finance/route-handler-location`.
- **MCP:** one endpoint, `src/app/api/mcp/route.ts`. It composes the generic server (`src/server/mcp/server.ts`, which imports no feature) with `getSession({ bearerToken })` + `workspaces.getCtx` as `authenticate` and `workspaces.requirePermission` as `authorize`. Guard order per tool call: authenticate, `no_membership`, permission, input validation, handler. A missing or invalid token gets `401` with a `WWW-Authenticate: Bearer resource_metadata=...` challenge. `src/server/mcp/registry.ts` collects each feature's `mcp.ts`. A token identifies the user (and the OAuth client); the workspace is chosen on each request from the user's current memberships, not fixed by the token. Tool design rules are in `.claude/agents/mcp.md` and the catalog in `docs/mcp/TOOLS.md`.
- **Inngest:** `src/app/api/inngest/route.ts` serves `src/server/inngest/registry.ts`, which collects each feature's `jobs.ts`. Event payloads are Zod schemas in the emitting feature's `events.ts`.
- **Proxy (`src/proxy.ts`):** only refreshes the session and redirects anonymous users; `/api/mcp` and the discovery paths are public. No data access.

## 6. Naming

| Thing | Convention | Example |
|---|---|---|
| Files and folders | kebab-case (Next.js route folders may use `[id]`, `(group)`, `_private`, `@slot`) | `wallet-card.tsx` |
| Components | PascalCase | `WalletCard` |
| Functions, variables | camelCase | `closeStatement` |
| Services | verb + noun | `createWallet(ctx, input)` |
| Server Actions | service name + `Action` | `createWalletAction` |
| Zod schemas | camelCase + `Schema`; type is PascalCase | `createWalletSchema` → `CreateWallet` |
| MCP tools | `<feature>_<verb>[_<object>]` | `transactions_list_upcoming` |
| Inngest events | `<feature>/<entity>.<past-verb>` | `transactions/transaction.created` |
| Tables, columns | snake_case, tables plural | `workspace_members.created_at` |
| Error codes | snake_case, `<entity>_<problem>` | `wallet_not_found` |

## 7. What enforces this

| Rule | Tool | Command |
|---|---|---|
| Feature levels, public doors, no cycles, layer direction, db and admin client location, no dev deps in `src` | dependency-cruiser (`.dependency-cruiser.cjs`) | `pnpm lint:deps` |
| Private feature imports, Drizzle only in `queries.ts`, admin client only in jobs, shared code stays client-safe (fast editor feedback) | ESLint `no-restricted-imports` | `pnpm lint` |
| `import "server-only"` in `src/server/**`, `service.ts`, `queries.ts`, `index.ts` | local rule `open-finance/require-server-only` | `pnpm lint` |
| `"use server"` only in `actions.ts` | local rule `open-finance/use-server-location` | `pnpm lint` |
| kebab-case files and folders | `eslint-plugin-check-file` | `pnpm lint` |
| JSDoc (description, `@param`, `@returns`, no types) on exported functions of `service.ts`, `rules.ts`, `index.ts`, `src/lib`, `src/server` | `eslint-plugin-jsdoc` | `pnpm lint` |
| No `any`, type-only imports, no unused vars, no `console.log` | typescript-eslint, ESLint core | `pnpm lint` |
| Types | `tsc --noEmit` (strict) | `pnpm typecheck` |
| Formatting | Prettier + Tailwind class sorting | `pnpm format:check` |
| Every feature has a README and a level | `scripts/check-features.mjs` | `pnpm check:features` |
| The rules above actually fire | `tests/architecture/*.test.mjs` | `pnpm test:architecture` |
| Every tool SDK is imported only by its layer (section 8) | dependency-cruiser rules `tool-*-only-in-*` and `lib-layer-server-access` + ESLint `no-restricted-imports` | `pnpm lint:deps`, `pnpm lint` |
| No `console.*` in `src` (use the logger) | ESLint `no-console` | `pnpm lint` |
| Feature graph picture | dependency-cruiser + Graphviz | `pnpm lint:graph` (SVG uploaded by CI) |

`pnpm check` runs everything except the build. CI (`.github/workflows/ci.yml`) runs it plus `pnpm build` on every PR.

When you change a rule, add or update a case in `tests/architecture/` so the test proves the rule still fires.

## 8. Tool boundaries

Every tool is reached through a layer. Features, routes, Server Actions, MCP tools and jobs never import a tool's SDK; each SDK has exactly one importer, its layer module. A layer exposes plain exported functions with typed, vendor-free signatures, validates its input with Zod and returns a `Result`. Callers can read it as a namespace: `import * as email from "@/lib/email"` then `email.sendMail(...)`.

Why: the vendor can change without touching features, call sites stay uniform, and tests fake the layer instead of the vendor.

| Tool | Kind | Layer | Location | Only importer of |
|---|---|---|---|---|
| Resend | external | email (`sendMail`) | `src/lib/email/` | `resend` |
| Supabase (Auth, Storage, Realtime) | external | auth and storage | `src/lib/supabase/` | `@supabase/*` |
| Inngest, sending events | external | jobs (`sendEvent`) | `src/lib/jobs/` | the `inngest` client |
| Drizzle | internal | data layer | `src/server/db/`, plus each feature's `queries.ts` | `drizzle-orm`, `postgres` |
| OpenTelemetry, pino | internal | observability | `src/server/observability/` | `@opentelemetry/*`, `pino` |
| Inngest, writing functions | internal | none, used directly | `src/features/*/jobs/**`, `jobs.ts`, `src/server/inngest/**` | may import `inngest` |

Rules:
- **External tools live in `src/lib/<tool>/`; internal tools live where their context is** (the data layer in `src/server`).
- A layer folder in `src/lib` is server-only (`import "server-only"`), except `src/lib/supabase/browser.ts`, the single client-safe Supabase file.
- A layer reads its own configuration from `src/server/env` (the only allowed import from `src/lib` into `src/server`), so callers never pass secrets.
- Each layer ships a fake (`fake.ts`) for tests.
- The layers are built when the first technical or product work needs them, with the minimum surface that work uses.

### Structured logs

The logger in `src/server/observability/` is the only importer of `pino`. Every line is one JSON object:

| Field | Meaning |
|---|---|
| `id` | unique id of the line (UUID v7) |
| `timestamp` | ISO 8601 UTC |
| `level` | `trace`, `debug`, `info`, `warn`, `error`, `fatal` |
| `context` | where the log comes from, `<feature>.<layer>`, e.g. `transactions.service` |
| `action` | what is being done, `<entity>.<verb>`, e.g. `statement.close` |
| `actor` | who is doing it: `{ type: "user" \| "mcp" \| "job" \| "system", id? }`, opaque ids only |
| `message` | human readable text, no personal data |
| `data` | payload or other useful information, redacted by the logger |
| `traceId`, `spanId` | from the active OpenTelemetry span, or `null` |
| `service` | the deployable, from configuration |

`id`, `timestamp`, `level`, `traceId`, `spanId` and `service` are filled by the logger; callers set `context`, `action`, `actor`, `message` and `data`. A Zod schema defines the shape, so a call without `context`, `action` or `message` fails the type check. Log ids (`userId`, `workspaceId`, `walletId`, ...) and values tied to them, such as an amount or a balance. Never log personal data (names, emails, phones, addresses, document, card or account numbers), free-text descriptions or secrets.
