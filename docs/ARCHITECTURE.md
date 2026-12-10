# Architecture · Open Finance

This is the living reference for how the code is organized. The decisions behind it are in [ADR-0001](adr/0001-architecture-modules-and-tenancy.md). If this guide and an accepted ADR disagree, the ADR wins, and this guide is fixed in the same PR.

## 1. Top-level layout

```
src/
  app/                  # Next.js routes and layouts only (thin)
    api/mcp/route.ts    # MCP server endpoint (Streamable HTTP)
    api/inngest/route.ts
  proxy.ts              # Next.js 16 proxy (refreshes the Supabase session)
  modules/<module>/     # one folder per business module (section 2)
  db/schema/<module>.ts # Drizzle schema, one file per module
  server/               # server-only infrastructure, no business rules
    env.ts              # Zod-validated environment
    db/                 # Drizzle client, withUserDb, admin client
    auth/               # session → Ctx (user, workspace, member, role)
    supabase/           # Supabase clients (server, browser)
    inngest/            # client + registry (imports modules' jobs.ts)
    mcp/                # server + registry (imports modules' mcp.ts)
    resend/             # client
  components/ui/        # shadcn components (generated, not edited by hand)
  components/           # shared, domain-free UI (layout, shell, empty states)
  hooks/                # shared, domain-free client hooks
  lib/                  # pure, client-safe utilities: money, dates, Result, errors, ids
supabase/migrations/    supabase/tests/ (pgTAP)
e2e/                    # Playwright
docs/                   # specs, ADRs, templates, this guide
```

`public/`, `.env*` and config files stay at the root.

## 2. Anatomy of a module

```
src/modules/<module>/
  README.md
  index.ts        # PUBLIC (server): services and types other modules and routes may use
  client.ts       # PUBLIC (client): components and hooks routes may render
  mcp.ts          # PUBLIC (registry only): MCP tool definitions
  jobs.ts         # PUBLIC (registry only): Inngest functions
  events.ts       # PUBLIC: Zod schemas of the events this module emits
  schemas.ts      # Zod contracts; types come from z.infer
  rules.ts        # pure business rules (no I/O)
  service.ts      # use cases: fn(ctx, input) → Result
  queries.ts      # Drizzle reads/writes on this module's own tables
  actions.ts      # "use server": auth → parse → service → Result
  components/     # UI
  emails/         # React Email templates
  mcp/            # tool implementations
  jobs/           # Inngest function implementations
```

Files that a module does not need are left out. Tests live next to the file they test: `rules.test.ts` (unit), `service.int.test.ts` (integration against local Supabase).

### Layers inside a module

```
actions.ts ─┐
mcp/      ──┼──► service.ts ──► queries.ts ──► db (withUserDb)
jobs/     ──┘        │
                     └──► rules.ts (pure)
components/ ──► actions.ts (mutations) · props from the route (reads)
```

- **Entry points** (`actions.ts`, `mcp/`, `jobs/`) are adapters: authenticate, build `Ctx`, parse with Zod, call one service, map the `Result`. No business logic.
- **Services** hold all business logic. Signature: `(ctx: Ctx, input: T) => Promise<Result<U>>`. They never read the session or cookies themselves.
- **Queries** are the only files that import `drizzle-orm` or `@/db/schema`. They touch only this module's tables.
- **Rules** are pure and synchronous: money math, period calculation, recurrence expansion.

## 3. Module graph

Modules form a directed acyclic graph. A module may import the **public doors** (`index.ts`, `events.ts`) of modules on a **lower level** only. Same-level and upward imports are forbidden.

```
L0  workspaces        (workspaces, members, roles, invitations)
L1  wallets           (bank accounts, credit cards, investments; scope)
L2  transactions      (income/outcome, due dates, recurrences, counterpart links)
L3  statements · budgets · goals
L4  reports
L5  notifications     (emails, reminders)
```

The dashboard is not a module: it is a route that composes the public doors of several modules.

To add a module, add it to this table, to `.dependency-cruiser.cjs` and to the boundaries config, in the PR that creates it (its ADR states its level).

### How to avoid a tangled graph

1. **One public door per audience.** Everything not exported from `index.ts`, `client.ts`, `mcp.ts`, `jobs.ts` or `events.ts` is private. `budgets/queries.ts` can never be imported from `transactions/*`.
2. **Dependencies point down only.** If a lower module needs to react to a higher one, it does not import it: the higher module listens to the lower module's event instead.
3. **Upward communication is by events.** `transactions` emits `transactions/created`; `budgets` handles it in `jobs/`. The emitter does not know who listens.
4. **Each module owns its tables.** Other modules read them through the owner's service, never through queries. Foreign keys point down the graph only. The single exception is `reports`, which may have read-only queries across modules (documented in its README).
5. **Routes compose.** A page that shows budgets next to transactions imports both modules' public doors; the modules do not import each other for UI.
6. **Shared code has no domain.** `lib/` is for money, dates, `Result` and errors. A type that belongs to a module lives in that module and is exported from its door.
7. **CI renders and guards the graph.** dependency-cruiser fails on cycles, upward imports and private-file imports, and publishes the module graph as an SVG artifact on every PR.

## 4. Tenancy, scope and data access

- **Workspace is the tenant.** Every user-data table has `workspace_id`. A user can belong to many workspaces; the active one is chosen in the UI and re-verified on every request.
- **Roles** per membership: `owner`, `admin`, `viewer`.
- **Scope** is a property of the wallet: `individual` (only the owning member sees it and its transactions) or `family` (every member of the workspace sees it). Transactions inherit the wallet's scope.
- **Ctx** = `{ userId, workspaceId, memberId, role, db }`, built once per request by `server/auth`. Services receive it; they never take ids of the caller from input.
- **RLS is always on for user requests.** `withUserDb(claims, fn)` opens a transaction, runs `set local role authenticated` and sets `request.jwt.claims`, then gives `fn` a Drizzle handle. Policies use SQL helpers (`is_member`, `has_role`, `can_see_wallet`). Services also filter by `ctx.workspaceId` (defense in depth).
- **The admin client** (bypasses RLS) lives in `server/db/admin.ts` and may be imported only from `modules/*/jobs/**` and `server/inngest/**`.

## 5. Money and reporting rules

- Amounts are `bigint` minor units + ISO 4217 currency. Transactions store a positive amount and a `type` (`income` or `outcome`).
- **Cash in hand comes from bank accounts only.** Card and investment transactions never change cash.
- **Internal movements** are bank transactions with a counterpart link: paying a card invoice (outcome, linked to the card wallet and statement), investing (outcome, linked to the investment wallet), redeeming (income, linked to the investment wallet).
- **Spending** (budgets, reports) = outcomes on bank and card wallets, **excluding** internal movements. A card purchase counts on its purchase date.
- **Investment balance** = contributions − redemptions + the investment wallet's own transactions (e.g. yield).
- **Report context:** `me` = my individual wallets + family wallets; `family` = family wallets only.

## 6. Naming

| Thing | Convention | Example |
|---|---|---|
| Files and folders | kebab-case | `card-statement.tsx` |
| Components | PascalCase | `WalletCard` |
| Services | verb + noun | `createWallet(ctx, input)` |
| Server Actions | service name + `Action` | `createWalletAction` |
| MCP tools | `<module>_<verb>[_<object>]` | `transactions_list_upcoming` |
| Inngest events | `<module>/<noun>.<past-verb>` | `transactions/transaction.created` |
| Tables | snake_case plural | `wallet_members` |
| Result | `{ ok: true, data } \| { ok: false, error: { code, message } }` | `code: 'wallet_not_found'` |

## 7. What enforces this

| Rule | Tool |
|---|---|
| Public doors only, levels respected, no cycles | `eslint-plugin-boundaries`, `dependency-cruiser` (CI) |
| `drizzle-orm` / `@/db/schema` only in `queries.ts` and `src/db` | ESLint `no-restricted-imports` |
| Admin db only in jobs | ESLint `no-restricted-imports` |
| Server code never reaches the client | `server-only` in `server/**`, `service.ts`, `queries.ts`; `client-only` where needed |
| `"use server"` only in `actions.ts` | custom ESLint rule |
| Every module has a README | `check:readme` |
| File names | `eslint-plugin-check-file` (kebab-case) |
