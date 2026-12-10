# ADR-NNNN · <Decision title>

> **How to use:** the `staff` agent creates `docs/adr/NNNN-<slug>.md` (sequential, 4 digits) from a spec in `Ready for ADR` status, with status `Draft`.
> The ADR turns the spec into technical decisions, an implementation plan, a TDD plan and phases with to-dos. A human approves it (`Draft` → `Accepted`). No production code is written before the ADR is `Accepted`.
> During implementation, the only edits allowed to an accepted ADR are checking to-dos and filling the test status column.
> Accepted ADRs are immutable: to change a decision, write a new ADR and mark the old one `Superseded by ADR-XXXX`.

| Field | Value |
|---|---|
| Status | Draft · Accepted · Rejected · Superseded by ADR-XXXX · Deprecated |
| Date | YYYY-MM-DD |
| Spec | SPEC-XXX (<Linear link>) |
| Feature | `src/features/<feature>/` |
| Authors | @ (human) · agent: staff (consulted: backend / frontend / qa / security) |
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
- RLS policies per table (select/insert/update/delete) and their predicate (`user_id = auth.uid()` …).
- Migration: file name and whether it is reversible.

### 4.2 Contracts (Zod)
- Input/output schemas in `src/features/<feature>/schemas.ts`, shared by Server Actions, Route Handlers, MCP and Inngest.

### 4.3 Backend
- Server Actions / Route Handlers (signature, authorization, errors).
- Inngest functions (event or cron, idempotency, retries).
- Resend emails (React Email template, trigger, opt-out).
- MCP tools (name, schema, permission scope).

### 4.4 Frontend
- Routes (App Router), Server vs Client Components, shadcn components used.
- States: empty, loading, error, success. Accessibility.

### 4.5 Diagram (optional)
```mermaid
sequenceDiagram
  participant U as User
  participant W as Next.js
  participant DB as Supabase
  U->>W: action
  W->>DB: query (RLS)
```

## 5. Security and privacy

| Threat (STRIDE) | Vector | Mitigation | Test that proves it |
|---|---|---|---|
| Elevation / IDOR | access another user's resource by id | RLS + handler check | `supabase/tests/<feature>.test.sql` / integration test |

- Data sent to third parties (LLM, Resend): which fields, minimization.
- New secrets (environment variables).

## 6. Implementation plan

How the decision gets built, in order. Each phase is a vertical slice that ends with green tests and can be reviewed on its own. Owners: `qa` (red tests), `backend` (data layer, authentication and authorization, Server Actions, Inngest, Resend, MCP), `frontend` (UI, UX, forms, accessibility).

### Phase 1 · <name>
Goal: <what works at the end of this phase>. Covers: AC-x, BR-y.

- [ ] `qa` · red tests for AC-x, BR-y (see section 7)
- [ ] `backend` · migration `<file>` with table `<t>` and RLS policies
- [ ] `backend` · Zod schemas in `src/features/<f>/schemas.ts`
- [ ] `backend` · Server Action `<name>` (auth, authorization, validation)
- [ ] `frontend` · route `<path>` with empty/loading/error/success states
- [ ] `frontend` · form `<name>` (shared Zod schema, labels, keyboard, errors)
- [ ] `staff` · phase tests green; feature README updated

### Phase 2 · <name>
Goal: … Covers: …

- [ ] …

### Final phase · Verification
- [ ] `staff` · every to-do above checked; no deviation from this ADR
- [ ] `staff` · `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:db`, `pnpm e2e`, `check:*` green
- [ ] `reviewer` · code review with no open blocking findings
- [ ] `security` · audit with zero open Critical/High
- [ ] `staff` · PR opened

## 7. Test plan (TDD)

Map **every** acceptance criterion and business rule from the spec to a test, grouped by phase. This table is written before any code, and each phase's tests must exist and fail (red) before that phase is implemented.

| Phase | AC / BR | Level | Test file | Scenario | Status |
|---|---|---|---|---|---|
| 1 | AC-1 | unit | `src/features/<f>/__tests__/<x>.test.ts` | | red / green |
| 1 | AC-1 | e2e | `e2e/<f>.spec.ts` | | |
| 1 | BR-1 | unit | | | |
| 1 | RLS | db | `supabase/tests/<f>.test.sql` | user B cannot read user A's data | |

## 8. Observability

Logs, metrics and alerts. Never log amounts, balances or personal data in plain text.

## 9. Rollout and rollback

- Feature flag? Staged migration (expand/contract)?
- How to roll back.

## 10. Consequences

- **Positive:**
- **Negative / debt taken on:**

## 11. Work breakdown (optional)

Linear issues derived from this ADR, one per phase.

- [ ] OF-___ · Phase 1
