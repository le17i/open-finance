# ADR-NNNN · <Decision title>

> **Product ADR:** `staff` writes it from a spec. **Technical ADR** (refactor, tooling, logger, infrastructure; no product behavior): a human creates it with `/write-adr`. It has no spec, so section 1 carries the problem, the goals and numbered requirements `R-1`, `R-2`, ... that take the place of AC and BR in the test plan; sections that do not apply (4.4, 4.5, product metrics) say `N/A` with a reason.
>
> **How to use:** the `staff` agent creates `docs/adr/NNNN-<slug>.md` (sequential, 4 digits) from a spec in `Ready for ADR` status, with status `Draft`.
> The ADR turns the spec into technical decisions, an implementation plan, a TDD plan and phases with to-dos. A human approves it (`Draft` → `Accepted`). No production code is written before the ADR is `Accepted`.
> During implementation, the only edits allowed to an accepted ADR are checking to-dos and filling the test status column.
> Accepted ADRs are immutable: to change a decision, write a new ADR and mark the old one `Superseded by ADR-XXXX`.

| Field | Value |
|---|---|
| Status | Draft · Accepted · Rejected · Superseded by ADR-XXXX · Deprecated |
| Type | product · technical |
| Date | YYYY-MM-DD |
| Spec | SPEC-XXX (<Linear link>), or `none (technical)` for a technical ADR |
| Design | DES-XXX (`docs/designs/SPEC-XXX-<slug>/handoff.md` or Linear id), or none |
| Feature | `src/features/<feature>/` |
| Authors | @ (human) · agent: staff (consulted: backend / frontend / qa) |
| Approved by | @ (human), YYYY-MM-DD |

---

## 1. Context

Summary of the spec in 3 to 5 lines and what already exists in the code that matters. Reference the spec's BR-x and AC-x.

## 2. Decision

What we will do, in affirmative sentences. E.g. "Bills will be modeled as `bills` with RRULE recurrence, and reminders will be triggered by a scheduled Inngest function."

## 3. Alternatives considered

| Option | Pros | Cons | Why not |
|---|---|---|---|
| A (chosen) | | | — |
| B | | | |

## 4. Technical design

### 4.1 Data model (Drizzle + Supabase Postgres)
- New or changed tables/columns (schema in `src/db/schema/<feature>.ts`).
- Money: `bigint` in minor units (cents) + `currency` (ISO 4217). Never `float`.
- RLS policies per table (select/insert/update/delete) and their predicate (`is_member(workspace_id)`, `can_see_wallet(wallet_id)` …; see `docs/ARCHITECTURE.md`).
- Migration: file name and whether it is reversible.

### 4.2 Contracts (Zod)
- Input/output schemas in `src/features/<feature>/schemas.ts`, shared by Server Actions, Route Handlers, MCP and Inngest.

### 4.3 Backend
- Server Actions / Route Handlers (signature, authorization, errors).
- Inngest functions (event or cron, idempotency, retries).
- Resend emails (React Email template, trigger, opt-out). Sent through the email layer, never the SDK.
- Tool layers (`ARCHITECTURE.md`, section 8) this feature uses or needs to add: email, jobs, Supabase, observability.
- Service functions shared by Server Actions and MCP tools.

### 4.4 MCP
How an LLM uses this feature through the MCP server. Written by `staff` with the `mcp` agent, from the spec's goals (section 3), user stories, ACs and BRs, and the catalog in `docs/mcp/TOOLS.md`.

| Spec goal / AC / BR | LLM intent | Tool | New or extend | Scope | Side effects | `confirm` | Notes |
|---|---|---|---|---|---|---|---|
| AC-1 | "what bills are due this week?" | `bills_list_upcoming` | new | read | none | no | paginated |
| BR-2 | "mark the rent bill as paid" | `bills_mark_paid` | extend `bills_update` · new param `paidAt` | write | updates | yes | idempotent by bill id |

- **Not exposed via MCP:** behaviors that stay web-only, and why.
- **Contract changes to existing tools:** additive only; list them. A breaking change needs its own migration plan.
- **Descriptions:** the draft description for each new tool (what, when to use, units, limits).

### 4.5 Frontend
- Design: link it when one exists (`docs/designs/`); this section references it instead of repeating it, and adds the technical choices.
- Routes (App Router), Server vs Client Components, shadcn components used.
- States: empty, loading, error, success. Accessibility.

### 4.6 Diagrams

Mermaid diagrams, see `docs/DIAGRAMS.md` for which type to use. Include the ones that apply and write "None" for the rest. Keep them in sync with sections 4.1 to 4.5.

**Data model** (`erDiagram`) for new or changed tables:

```mermaid
erDiagram
  WORKSPACE ||--o{ EXAMPLE : has
  EXAMPLE {
    uuid id PK
    uuid workspace_id FK
  }
```

**Main flow** (`sequenceDiagram`) for each key use case, across UI, Server Action, service, database, Inngest, Resend and MCP:

```mermaid
sequenceDiagram
  participant U as User
  participant A as Server Action
  participant S as service.ts
  participant DB as Postgres (RLS)
  U->>A: action
  A->>S: useCase(ctx, input)
  S->>DB: query (withUserDb)
```

**States** (`stateDiagram-v2`) for every status the feature introduces or changes, and **process** (`flowchart`) for jobs and decision logic, when they apply.

## 5. Security and audit plan

Written by the `staff` agent. This section is the `auditor` agent's brief: it runs every item below, then its baseline checklists. Be specific to this feature: name the tables, actions, routes and tools.

### 5.1 Threat model (STRIDE)

| ID | Threat | Vector | Mitigation | Test that proves it |
|---|---|---|---|---|
| T-1 | Elevation / IDOR | user B reads user A's `<resource>` by id | RLS + session `userId` filter in the action | `supabase/tests/<feature>.test.sql` + integration test |

### 5.2 Data and privacy
- New personal or financial data: field, purpose, retention, deletion when the account is deleted.
- Data sent to third parties (LLM, Resend): which fields, minimization.
- New secrets (environment variables).

### 5.3 Review focus
What the auditor must look at closely in the code, beyond the baseline. E.g. "the balance recalculation in `<file>` runs in one transaction", "the form and the Server Action share the same Zod schema".

- R-1 ·

### 5.4 Security review checklist (static)
Feature-specific checks. E.g. "RLS policies for select/insert/update/delete on `<table>`", "`<action>` calls `getUser()` before reading input", "no amounts in email subjects".

- S-1 ·

### 5.5 Pentest scenarios (dynamic)
Attacks to run against localhost or a preview, with the expected safe result.

| ID | Surface | Attack | Expected result |
|---|---|---|---|
| P-1 | Server Action `<name>` | call with B's session and A's `<id>` | `{ ok: false }`, no data returned, nothing changed |
| P-2 | PostgREST `/rest/v1/<table>` | anon key + B's JWT, `select` A's rows | empty result |
| P-3 | MCP tool `<feature>_<verb>` | read-scope token calls a write tool | rejected |

## 6. Implementation plan

How the decision gets built, in order. Each phase is a vertical slice that ends with green tests and can be reviewed on its own. Owners: `qa` (red tests), `backend` (data layer, authentication and authorization, Server Actions, service functions, Inngest, Resend), `mcp` (MCP tools), `frontend` (UI, UX, forms, accessibility), `observability` (logs, traces, metrics, alerts, dashboards).

### Delivery

How the work reaches `main`. A feature with more than one phase, or an estimated diff above about 400 changed lines, is delivered as a **feature PR plus small PRs** (`docs/PULL_REQUESTS.md`); otherwise as a single PR.

- **Mode:** single PR · feature PR + small PRs
- **Feature branch:** `feat/<feature>`

| Small PR | Phase | Scope | Depends on | Estimated size |
|---|---|---|---|---|
| `feat/<feature>-p1-schema` | 1 | migration, RLS, pgTAP | none | ~150 lines |
| `feat/<feature>-p1-service` | 1 | rules, service, tests | `-p1-schema` | ~250 lines |

### Phase 1 · <name>
Goal: <what works at the end of this phase>. Covers: AC-x, BR-y.

- [ ] `qa` · red tests for AC-x, BR-y (see section 7)
- [ ] `backend` · migration `<file>` with table `<t>` and RLS policies
- [ ] `backend` · Zod schemas in `src/features/<f>/schemas.ts`
- [ ] `backend` · Server Action `<name>` (auth, authorization, validation)
- [ ] `mcp` · tool `<feature>_<verb>` (new / extend `<tool>`), catalog updated
- [ ] `frontend` · route `<path>` with empty/loading/error/success states
- [ ] `frontend` · form `<name>` (shared Zod schema, labels, keyboard, errors)
- [ ] `observability` · logs, spans and metrics for `<surfaces>`; alerts and dashboard per section 8
- [ ] `staff` · phase tests green; feature README updated; small PR(s) opened, reviewed and merged into the feature PR

### Phase 2 · <name>
Goal: … Covers: …

- [ ] …

### Final phase · Verification
- [ ] `staff` · every to-do above checked; no deviation from this ADR; section 4.6 diagrams match the implemented behavior
- [ ] `staff` · `pnpm check`, `pnpm test`, `pnpm test:db`, `pnpm e2e`, `pnpm build` green
- [ ] `auditor` · review, security and pentest against section 5: zero open Blocking/Critical/High
- [ ] `staff` · feature PR body completed and marked ready for review

## 7. Test plan (TDD)

Map **every** acceptance criterion and business rule from the spec (or every requirement `R-n` of a technical ADR) to a test, grouped by phase. This table is written before any code, and each phase's tests must exist and fail (red) before that phase is implemented.

| Phase | AC / BR | Level | Test file | Scenario | Status |
|---|---|---|---|---|---|
| 1 | AC-1 | unit | `src/features/<f>/__tests__/<x>.test.ts` | | red / green |
| 1 | AC-1 | e2e | `e2e/<f>.spec.ts` | | |
| 1 | BR-1 | unit | | | |
| 1 | RLS | db | `supabase/tests/<f>.test.sql` | user B cannot read user A's data | |

## 8. Observability

Written by `staff` with the `observability` agent, from the spec's success metrics (section 3), ACs and edge cases, and every surface in section 4. Implemented by `observability`. Logs follow the structured log in `ARCHITECTURE.md` (section 8): name each `context` and `action`. **Never** log, trace or tag personal data (names, emails, phones, addresses, document, card or account numbers), transaction descriptions or tokens: identify people and things by id (`userId`, `workspaceId`, `walletId`, ...). Amounts and balances are allowed when tied to an id.

### 8.1 Signals per surface

| Surface | Logs (level · event) | Trace span | Metrics | Errors reported |
|---|---|---|---|---|
| Server Action `<name>` | `info` · `<feature>.<action>.succeeded` | `<feature>.<action>` | duration, outcome count | server errors only |
| Inngest `<function>` | `warn` · retry, `error` · exhausted | function + steps | runs, retries, failures | final failure |
| MCP tool `<feature>_<verb>` | `info` · call outcome | `mcp.<tool>` | calls, rejections (scope/confirm), latency | server errors only |
| Email `<template>` | `info` · sent / failed | — | sent, bounced, failed | send failure |
| Route `<path>` | — | — | Web Vitals | client errors |

### 8.2 Product metrics
How each success metric from the spec becomes measurable.

| Spec goal / metric | Event or query | Properties (no PII) | Where it is computed |
|---|---|---|---|
| | | | |

### 8.3 Alerts

| Alert | Condition (threshold · window) | Severity | Runbook (first thing to check) |
|---|---|---|---|
| | | | |

### 8.4 Dashboards
- Which dashboard shows this feature, and its panels.

### 8.5 Privacy checks
- Fields explicitly redacted, and the test that proves no PII reaches logs, traces or the error tracker.

## 9. Rollout and rollback

- Feature flag? Staged migration (expand/contract)?
- How to roll back.

## 10. Consequences

- **Positive:**
- **Negative / debt taken on:**

## 11. Work breakdown (optional)

Linear issues derived from this ADR, one per phase.

- [ ] OF-___ · Phase 1
