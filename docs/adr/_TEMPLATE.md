# ADR-NNNN · <Decision title>

> **How to use:** create `docs/adr/NNNN-<slug>.md` (sequential, 4 digits) from a spec in `Ready for ADR` status.
> The ADR turns the spec into technical decisions. No production code is written before the ADR is `Accepted`.
> Accepted ADRs are immutable: to change a decision, write a new ADR and mark the old one `Superseded by ADR-XXXX`.

| Field | Value |
|---|---|
| Status | Proposed · Accepted · Rejected · Superseded by ADR-XXXX · Deprecated |
| Date | YYYY-MM-DD |
| Spec | SPEC-XXX (<Linear link>) |
| Feature | `src/features/<feature>/` |
| Authors | @ (human) · agent(s): backend / frontend |
| Required reviewers | security, qa |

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

## 6. Test plan (TDD)

Map **every** acceptance criterion from the spec. This table is written before any code, and the listed tests must exist and fail (red) before implementation.

| AC / BR | Level | Test file | Scenario |
|---|---|---|---|
| AC-1 | unit | `src/features/<f>/__tests__/<x>.test.ts` | |
| AC-1 | e2e | `e2e/<f>.spec.ts` | |
| BR-1 | unit | | |
| RLS | db | `supabase/tests/<f>.test.sql` | user B cannot read user A's data |

## 7. Observability

Logs, metrics and alerts. Never log amounts, balances or personal data in plain text.

## 8. Rollout and rollback

- Feature flag? Staged migration (expand/contract)?
- How to roll back.

## 9. Consequences

- **Positive:**
- **Negative / debt taken on:**

## 10. Work breakdown

Linear issues derived from this ADR (one per testable vertical slice).

- [ ] OF-___ ·
