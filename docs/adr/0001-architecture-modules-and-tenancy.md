# ADR-0001 · Architecture, modules and tenancy

| Field | Value |
|---|---|
| Status | Draft |
| Date | 2026-12-10 |
| Spec | none (platform foundation, decided with the maintainer in the architecture discussion) |
| Modules | `src/server/`, `src/modules/workspaces/`, project layout and lint config |
| Authors | @le17i (human) · agent: staff |
| Approved by | |

---

## 1. Context

The repository is a fresh Next.js 16 + shadcn template with `app/`, `components/`, `lib/` and `hooks/` at the root. The workflow (`docs/WORKFLOW.md`) builds one feature at a time with agents, so the code needs a layout where each feature has a clear home, the agents have clear ownership, and linters can reject tangled imports.

Domain facts agreed with the maintainer:

- **Workspace is the tenant.** A user can belong to several workspaces, with the role `owner`, `admin` or `viewer`.
- **Individual vs family context.** Individual data is visible only to the member who owns it; family data is visible to every member of the workspace. Reports run in one of these contexts.
- **Wallets** are bank accounts, credit cards and investments. Bank accounts are the base for "money in hand".
- **Credit cards** group their transactions into an invoice. The invoice payment is an outcome transaction on a bank account wallet. Until it is paid, the bank balance does not change.
- **Investments** follow the same rule: money moving between a bank account and an investment is a transaction on the bank account (outcome when investing, income when redeeming).
- **Transactions** always belong to a wallet, are `income` or `outcome`, may have a `due_date`, and may be recurring.
- Modules are isolated but may call each other through a public API. The import graph must not become tangled.
- The MCP server lives inside the Next.js app. RLS is enforced on the Drizzle connection.

## 2. Decision

1. **Application code moves to `src/`.** `app/`, `components/`, `lib/` and `hooks/` move under `src/`; `@/*` maps to `./src/*`. Config, `public/` and `.env*` stay at the root (Next.js `src` folder convention).
2. **Code is organized by business module** in `src/modules/<module>/` (vertical slices), not by technical layer. The anatomy, layers and naming are defined in [`docs/ARCHITECTURE.md`](../ARCHITECTURE.md).
3. **Each module has public doors**: `index.ts` (server services and types), `client.ts` (UI), `events.ts` (event schemas), `mcp.ts` and `jobs.ts` (imported only by the MCP and Inngest registries). Every other file is private to the module.
4. **Modules form a leveled DAG**: L0 `workspaces` → L1 `wallets` → L2 `transactions` → L3 `statements`, `budgets`, `goals` → L4 `reports` → L5 `notifications`. A module imports only public doors of lower levels. Upward communication is by Inngest events. Each module owns its tables; foreign keys point down only; `reports` is the only module allowed read-only queries across modules.
5. **One service layer serves every entry point.** Server Actions, MCP tools and Inngest jobs are thin adapters over `service.ts` functions with the signature `(ctx, input) → Result`.
6. **Tenancy and scope.** Every user-data table has `workspace_id`. Wallets carry `scope` (`individual` | `family`) and `owner_member_id`; transactions inherit visibility from their wallet. `Ctx = { userId, workspaceId, memberId, role, db }` is built per request by `src/server/auth` after verifying membership; it is never taken from input. MCP tokens are bound to one user and one workspace.
7. **RLS is enforced on Drizzle.** `withUserDb(claims, fn)` runs `fn` inside a transaction with `set local role authenticated` and `request.jwt.claims` set, so Postgres RLS applies. Policies use `security definer` helpers `is_member(ws)`, `has_role(ws, roles[])` and `can_see_wallet(wallet_id)`. Services also filter by `ctx.workspaceId`. The RLS-bypassing admin client is importable only from Inngest jobs.
8. **Money and reporting rules** (binding for the wallets, transactions, statements, budgets and reports ADRs):
   - Cash in hand = bank account wallets only.
   - Internal movements (invoice payment, investing, redeeming) are bank transactions with a counterpart link to the card/investment wallet (and the statement for invoices).
   - Spending = outcomes on bank and card wallets, excluding internal movements; a card purchase counts on its purchase date.
   - Report context `me` = my individual wallets + family wallets; `family` = family wallets only.
9. **The MCP server** is one Streamable HTTP endpoint at `src/app/api/mcp/route.ts`; `src/server/mcp` registers the tools exported by each module's `mcp.ts`.
10. **Enforcement** by `eslint-plugin-boundaries`, `no-restricted-imports`, `server-only`, `eslint-plugin-check-file`, `dependency-cruiser` in CI (fails on violations, publishes the graph), and `check:readme`.

## 3. Alternatives considered

| Option | Pros | Cons | Why not |
|---|---|---|---|
| **A. `src/modules` vertical slices + leveled DAG (chosen)** | one home per feature; maps to one ADR and one README per module; lintable boundaries; agents own layers inside a module | cross-module reads need a service call or an event | — |
| B. Layer-based (`src/actions`, `src/services`, `src/db`) | familiar, fewer folders | every feature touches every folder; boundaries between features cannot be linted | tangles quickly as features grow |
| C. Monorepo packages per module | hard boundaries by package | heavy tooling for a single app; slows the agent loop | premature; boundaries lint gives most of the value |
| D. Keep code at the root | no move | root mixes ~15 config files with code; globs for lint/coverage get longer | the move is cheap now and expensive later |
| **RLS: role + claims in a Drizzle transaction (chosen)** | real Postgres RLS on every user query; same policies protect PostgREST | one transaction per request; must set claims correctly | — |
| RLS: filter by user in code only | simplest | one missing `where` leaks another workspace's data | no defense in depth for financial data |
| RLS: supabase-js for reads, Drizzle for writes | RLS on reads for free | two data APIs, two type systems | inconsistency |
| **Scope on the wallet (chosen)** | one place decides visibility; transactions inherit | moving a wallet between scopes moves all its history | — |
| Scope on each transaction | fine-grained | easy to leak by mistake; reports get complex | not needed by the domain |
| Scope on the workspace | simplest | a family workspace could not hold private data | does not match "individual holds transactions for you only" |
| **Internal movements as income/outcome + counterpart link (chosen)** | matches how the maintainer reads a bank statement | reports must exclude linked movements from spending | — |
| A third `transfer` type | explicit | differs from the maintainer's model | rejected in discussion |

## 4. Technical design

### 4.1 Data model (this ADR builds only `workspaces`)

- `workspaces(id, name, created_at)`.
- `workspace_members(id, workspace_id, user_id → auth.users, role enum('owner','admin','viewer'), created_at)`, unique `(workspace_id, user_id)`. At least one `owner` per workspace (enforced in the service and by a constraint trigger).
- SQL helpers in the `private` schema, `security definer`, `stable`, `set search_path = ''`: `is_member(ws uuid)`, `has_role(ws uuid, roles text[])`. `can_see_wallet` ships with the wallets ADR.
- RLS on both tables. `workspaces`: select if `is_member(id)`; update if `has_role(id, '{owner,admin}')`; delete if `has_role(id, '{owner}')`; insert through the `createWorkspace` service, which also inserts the owner membership in the same transaction. `workspace_members`: select if `is_member(workspace_id)`; insert/update/delete if `has_role(workspace_id, '{owner,admin}')`, and only an owner can grant or remove `owner`.
- Every later user-data table carries `workspace_id` with a composite foreign key to its parent (e.g. `(workspace_id, wallet_id)`) so a row can never point to another workspace's parent.

Wallets, transactions and statements get their own spec and ADR and must follow decision 8.

### 4.2 Contracts

- `src/lib/result.ts`: `Result<T> = { ok: true, data: T } | { ok: false, error: { code: string, message: string } }`.
- `src/server/auth/ctx.ts`: `Ctx` type and `getCtx()` (reads the Supabase user with `getUser()`, the active workspace cookie, verifies membership, returns `Result<Ctx>`).
- `src/modules/workspaces/schemas.ts`: `createWorkspaceInput`, `inviteMemberInput`, `changeRoleInput`.

### 4.3 Backend

- `src/server/env.ts` (Zod), `src/server/db/client.ts` (postgres-js + Drizzle), `src/server/db/with-user-db.ts`, `src/server/db/admin.ts`.
- `src/proxy.ts` refreshes the Supabase session cookie (Next.js 16 proxy convention).
- `workspaces` services: `createWorkspace`, `listMyWorkspaces`, `switchWorkspace`, `changeMemberRole`. Invitations by email wait for the notifications module.
- Registries: `src/server/mcp/registry.ts` and `src/server/inngest/registry.ts`, empty until modules export tools and jobs.

### 4.4 MCP

| Goal | LLM intent | Tool | New or extend | Scope | Side effects | `confirm` | Notes |
|---|---|---|---|---|---|---|---|
| Know which workspace the token acts on | "which workspace am I in?" | `workspaces_get_current` | new | read | none | no | returns name, role, member count |

- **Not exposed via MCP:** creating workspaces, changing roles and removing members stay web-only (account-level, high impact).
- The MCP endpoint, token model (one user + one workspace, `read`/`write` scopes) and registry are created in this ADR; token issuing UI comes with its own spec.

### 4.5 Frontend

- Workspace switcher in the app shell (`src/components/app-shell/`), reading from `workspaces` `client.ts`.
- No other UI in this ADR.

### 4.6 Diagram

```mermaid
flowchart TB
  subgraph entry[Entry points]
    A[Server Actions]
    M[MCP tools]
    J[Inngest jobs]
  end
  A & M & J --> S[service.ts]
  S --> R[rules.ts]
  S --> Q[queries.ts]
  Q --> W[withUserDb: role authenticated + claims]
  W --> PG[(Postgres + RLS)]
  J -. admin only .-> AD[admin client] --> PG
```

## 5. Security and audit plan

### 5.1 Threat model

| ID | Threat | Vector | Mitigation | Test that proves it |
|---|---|---|---|---|
| T-1 | Cross-tenant read | user B reads workspace A by id | RLS `is_member` + service filter | `supabase/tests/workspaces.test.sql`, `service.int.test.ts` |
| T-2 | Privilege escalation | viewer/admin promotes self to owner | RLS + service rule: only owners grant `owner` | pgTAP + integration |
| T-3 | Spoofed workspace | forged active-workspace cookie | `getCtx` re-verifies membership every request | integration |
| T-4 | RLS bypass | Drizzle query outside `withUserDb` | lint: db only in `queries.ts`; queries receive the scoped handle from `Ctx` | lint fixture test |
| T-5 | Admin client misuse | admin db imported from an action | `no-restricted-imports` | lint fixture test |
| T-6 | Orphan workspace | last owner removed | constraint trigger + service rule | pgTAP |
| T-7 | Server code shipped to client | `service.ts` imported by a Client Component | `server-only` | build test |

### 5.2 Data and privacy
- New data: workspace name, membership and role. Deleted with the workspace; memberships deleted when the user account is deleted.
- New secrets: `DATABASE_URL`, `SUPABASE_JWT_SECRET` (if needed for claims), `SUPABASE_SERVICE_ROLE_KEY` (admin, server only).

### 5.3 Review focus
- R-1 · `withUserDb` sets `role` and `request.jwt.claims` with `set local` inside the transaction, so nothing leaks across pooled connections.
- R-2 · `security definer` helpers set `search_path = ''` and live outside exposed schemas.
- R-3 · `getCtx` uses `getUser()`, not `getSession()`.

### 5.4 Security review checklist
- S-1 · RLS enabled with select/insert/update/delete policies on `workspaces` and `workspace_members`.
- S-2 · No `workspaceId`/`userId` of the caller accepted from input in any action or tool.
- S-3 · `admin.ts` imported only from allowed paths (dependency-cruiser report).

### 5.5 Pentest scenarios

| ID | Surface | Attack | Expected result |
|---|---|---|---|
| P-1 | PostgREST `/rest/v1/workspaces` | B's JWT selects A's workspace | empty result |
| P-2 | Server Action `changeMemberRoleAction` | admin sets own role to owner | `{ ok: false }`, nothing changed |
| P-3 | Cookie | set active workspace to A's id as B | treated as no workspace; redirect to picker |
| P-4 | MCP `workspaces_get_current` | token for workspace A used with header for B | rejected |

## 6. Implementation plan

### Phase 1 · Layout and boundaries
Goal: code under `src/`, and the linters reject forbidden imports.

- [ ] `qa` · lint fixture tests: private-file import, upward import, cycle, drizzle outside `queries.ts`, admin db outside jobs, `"use server"` outside `actions.ts` (each must fail lint)
- [ ] `backend` · move `app/`, `components/`, `lib/`, `hooks/` to `src/`; `tsconfig` paths; `components.json` CSS path
- [ ] `backend` · ESLint: `eslint-plugin-boundaries`, `no-restricted-imports`, `eslint-plugin-check-file`, custom `"use server"` rule
- [ ] `backend` · `.dependency-cruiser.cjs` with module levels; CI job that fails on violations and uploads the graph SVG
- [ ] `backend` · `check:readme` script
- [ ] `staff` · `pnpm lint`, `pnpm typecheck`, `pnpm build` green

### Phase 2 · Server foundation and RLS
Goal: a request gets a `Ctx` and every query runs under RLS.

- [ ] `qa` · integration tests for `withUserDb` (RLS applies; claims do not leak between transactions), `getCtx` (no user, non-member, member)
- [ ] `backend` · local Supabase setup, `env.ts`, Drizzle client, `withUserDb`, `admin.ts`, `Result`, `proxy.ts`
- [ ] `staff` · phase tests green

### Phase 3 · Workspaces module
Goal: a user creates and switches workspaces; roles are enforced.

- [ ] `qa` · pgTAP for every policy (positive and negative, T-1, T-2, T-6); integration tests for services
- [ ] `backend` · migration, schema, helpers, services, actions
- [ ] `mcp` · MCP endpoint, token auth, registry, `workspaces_get_current`, catalog updated
- [ ] `frontend` · workspace switcher with empty/loading/error states
- [ ] `staff` · module README; phase tests green

### Final phase · Verification
- [ ] `staff` · every to-do above checked; no deviation from this ADR
- [ ] `staff` · `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:db`, `pnpm e2e`, `check:*` green
- [ ] `auditor` · review, security and pentest against section 5: zero open Blocking/Critical/High
- [ ] `staff` · draft PR marked ready for review

## 7. Test plan (TDD)

| Phase | Item | Level | Test file | Scenario | Status |
|---|---|---|---|---|---|
| 1 | T-4, T-5, decision 3–4 | lint | `tests/lint/boundaries.test.ts` | each forbidden import in `tests/lint/fixtures/` fails | red |
| 1 | T-7 | build | `tests/lint/server-only.test.ts` | client import of a service fails | red |
| 2 | decision 7 | integration | `src/server/db/with-user-db.int.test.ts` | RLS applies; claims reset after commit | red |
| 2 | T-3 | integration | `src/server/auth/ctx.int.test.ts` | non-member cookie → error | red |
| 3 | T-1, T-2, T-6 | db | `supabase/tests/workspaces.test.sql` | cross-tenant, escalation, last owner | red |
| 3 | services | integration | `src/modules/workspaces/service.int.test.ts` | create, list, switch, change role | red |
| 3 | P-4 | integration | `src/modules/workspaces/mcp/get-current.int.test.ts` | wrong workspace rejected | red |

## 8. Observability

Log `code` of failed `Result`s with module, action and request id. Never log amounts, names or emails.

## 9. Rollout and rollback

No users yet. Each phase is a separate commit on the PR; rollback is a revert.

## 10. Consequences

- **Positive:** one predictable home per feature; agents own clear layers; tangles are caught in CI; RLS protects every user query, including PostgREST.
- **Negative / debt:** one transaction per request for RLS; adding a module needs config updates; `reports` cross-module queries must be watched in review.
