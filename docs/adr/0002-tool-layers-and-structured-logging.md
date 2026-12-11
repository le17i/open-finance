# ADR-0002 · Tool layers and structured logging

> Technical ADR written with `/write-adr`: no spec, no product behavior. Requirements `R-n` in section 1 take the place of AC and BR in the test plan.

| Field | Value |
|---|---|
| Status | Accepted |
| Type | technical |
| Date | 2026-12-11 |
| Spec | none (technical) |
| Design | none |
| Feature | `src/lib/{email,jobs,supabase}/`, `src/server/observability/`, lint and graph rules |
| Amends | ADR-0001 (accepted, not edited): the Supabase clients move from `src/server/supabase/` to `src/lib/supabase/`, and the logger lives in `src/server/observability/`. Where the two ADRs differ, this one wins |
| Authors | @le17i (human) · agent: staff |
| Approved by | @le17i, 2026-12-11 |

---

## 1. Context

`docs/ARCHITECTURE.md` section 8 (merged in the tool boundaries docs PR) says every tool is reached through a layer, and defines the structured log. Nothing enforces it yet and the layers do not exist: the repo has only `src/server/db`, `src/server/env.ts` and `src/lib/result.ts`. Without enforcement, the first feature to `import { Resend } from "resend"` or to call `console.log` sets the pattern for the rest.

Goals: a vendor SDK is imported in exactly one place; features call small typed functions; tests fake the layer; every log line has the same shape and carries the trace ids.

Requirements:

- **R-1** · `resend`, `@supabase/*` and the `inngest` client are importable only from their layer folders (`src/lib/email`, `src/lib/supabase`, `src/lib/jobs`). Inngest function code in `src/features/*/jobs/**`, `src/features/*/jobs.ts` and `src/server/inngest/**` may import `inngest` directly. Any other import fails `pnpm lint:deps` and `pnpm lint`.
- **R-2** · `pino` and `@opentelemetry/*` are importable only from `src/server/observability`. `drizzle-orm` and `postgres` keep their current rules.
- **R-3** · `console.*` is an error in non-test code under `src` (today `warn` and `error` are allowed).
- **R-4** · `sendMail(input)` (`@/lib/email`) validates input with Zod, sends through Resend, returns a `Result`, never throws for provider errors and never logs recipient addresses or body.
- **R-5** · `sendEvent(event)` (`@/lib/jobs`) validates the event against the registered Zod schema and returns a `Result`; an unknown event name or invalid payload is rejected before any network call.
- **R-6** · `@/lib/supabase` exposes the server client factory (`server.ts`, server-only) and the browser client factory (`browser.ts`, the only client-safe layer file).
- **R-7** · The logger emits one JSON object per line with `id`, `timestamp`, `level`, `context`, `action`, `actor`, `message`, `data`, `traceId`, `spanId`, `service`. A call missing `context`, `action` or `message` fails the type check.
- **R-8** · `traceId` and `spanId` come from the active OpenTelemetry span and are `null` when there is none.
- **R-9** · Logs identify people and things **by id only** (`userId`, `workspaceId`, `walletId`, `transactionId`, ...). Personal information never reaches the output: names, emails, phone numbers, addresses, document numbers, card and account numbers, free-text descriptions, and secrets (`token`, `password`, `authorization`, `apikey`, `secret`, `cookie`). The type of `data` steers callers to ids (`*Id` keys, numbers and booleans), and the logger redacts by key and by value as a backstop. Amounts and balances may be logged because they are tied to an id, not to a person. This keeps logs safe to keep and share for debugging.
- **R-10** · Each layer reads its configuration from `@/server/env` (extended with the new variables); callers never pass secrets. The only imports from `src/lib` into `src/server` are the layers importing `env` and `observability`.
- **R-11** · Every layer ships a fake (`fake.ts`) usable in tests, and tests of other code mock nothing vendor-specific.
- **R-12** · `docs/ARCHITECTURE.md`, `docs/CONVENTIONS.md` and the feature README template stay consistent with the implemented rules, and their "(lint)" claims are true.

## 2. Decision

- Enforce R-1 to R-3 first, test-first, with the existing architecture-test mechanism (fixtures marked `// VIOLATION <rule>` and ESLint rule tests).
- Build only the layers the platform needs now: `email`, `jobs`, `supabase`, `observability`. Surface is the minimum that R-4 to R-9 describe; later features extend it.
- Layers are plain exported functions (usable as `import * as email from "@/lib/email"`), created from injected collaborators by a factory so tests can replace the vendor client (`createEmailLayer({ send })`, with the default instance built from `env`).
- `src/lib/<layer>` folders start with `import "server-only"`, except `src/lib/supabase/browser.ts`.
- Names assumed for new environment variables (`RESEND_API_KEY`, `EMAIL_FROM`, `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`, `LOG_LEVEL`, `SERVICE_NAME`): the second and later are optional in development.

## 3. Alternatives considered

| Option | Pros | Cons | Why not |
|---|---|---|---|
| A (chosen) · layers in `src/lib/<tool>`, enforced by lint and the graph | One import point per vendor, easy to fake, swap without touching features | A little indirection; layers must be kept minimal | — |
| B · layers in `src/server/<tool>` | Matches where infrastructure already lives | The browser Supabase client cannot live in server code; `src/lib` is where you chose external tools to go | Your decision |
| C · call SDKs directly, document the convention | No code | Nothing stops a bypass; every test mocks a vendor | Fails R-1 |
| D · classes with a DI container | Familiar OOP shape | Heavy for this size; plain functions and factories do the same | Over-engineering |
| E · `console` plus a log shipper | No dependency | No structure, no trace ids, no redaction | Fails R-3, R-7 to R-9 |

## 4. Technical design

### 4.1 Data model
None. No tables, policies or migrations.

### 4.2 Contracts (Zod)

- `sendMailSchema`: `{ to: string (email) | string[], subject, template, props }` where `template` is a key of a registered React Email template map.
- Event registry for `sendEvent`: each feature exports its event schemas from `events.ts`; `src/lib/jobs` accepts a registry type `Record<name, ZodType>` so it does not import features (`shared-is-domain-free` holds). The app composes the registry in `src/server/inngest/registry.ts` and passes it to the default `sendEvent` instance (assumed; see open questions).
- `logEntrySchema`: the fields in R-7; `actor` is `{ type: "user" | "mcp" | "job" | "system", id?: string }`.

### 4.3 Backend

```
src/lib/
  email/      index.ts (sendMail), resend.ts (only importer of "resend"), fake.ts
  jobs/       index.ts (sendEvent), inngest-client.ts (only importer of "inngest" outside job code), fake.ts
  supabase/   server.ts, browser.ts (only importers of "@supabase/*")
src/server/
  observability/  index.ts (createLogger), logger.ts (only importer of "pino"), redact.ts, trace.ts (only importer of "@opentelemetry/api"), fake.ts
  env.ts          + new variables
```

- **Result handling:** layers return `Result<T, LayerError>` with codes such as `email_invalid_input`, `email_provider_failed`, `job_unknown_event`, `job_invalid_payload`, `job_send_failed`. Provider messages are logged (redacted) and not returned.
- **Logger usage:** `const log = createLogger("transactions.service")`; `log.info({ action: "statement.close", actor, message, data })`. The factory fills `id` (UUID v7), `timestamp` (ISO UTC), `level`, `service`, `traceId`, `spanId`.
- **Pino:** `messageKey: "message"`, custom timestamp, `mixin` for the filled fields, a recursive `redact` step on `data` (nested objects and arrays): a key denylist (`name`, `fullName`, `email`, `phone`, `address`, `document`, `cpf`, `card`, `cardNumber`, `account`, `accountNumber`, `iban`, `description`, `note`, plus the secret keys in R-9) and a value scrubber for emails and for digit sequences of 11 or more digits (card, account and document numbers, with or without separators). Redacted values become `"[redacted]"`; the key stays so the gap is visible. `pino` goes in `serverExternalPackages` of `next.config.ts`. Output is JSON on stdout; pretty printing only through a dev pipe.
- **Lint and graph:**
  - dependency-cruiser rule `tool-only-in-layer`, one entry per package group, with the Inngest-function paths as the exception.
  - ESLint `no-restricted-imports` groups for the same packages in the matching file sets, and `no-console` without allowances.
  - `shared-is-domain-free` gets one narrow exception: files in `src/lib/{email,jobs,supabase}/` may import `src/server/env.ts` and `src/server/observability/index.ts`.
  - `require-server-only` extends to `src/lib/{email,jobs,supabase}/**` except `browser.ts`.

### 4.4 MCP
N/A. No MCP tool changes.

### 4.5 Frontend
N/A. The browser Supabase client is a layer file only; no UI changes.

### 4.6 Diagrams

```mermaid
flowchart LR
  F[features, actions, routes] --> E["@/lib/email"]
  F --> J["@/lib/jobs"]
  F --> S["@/lib/supabase"]
  F --> L["@/server/observability"]
  E --> R[resend]
  J --> I[inngest client]
  S --> SB["@supabase/*"]
  L --> P[pino]
  L --> O["@opentelemetry/api"]
  E --> L
  J --> L
  JF["features/*/jobs (Inngest functions)"] -.direct.-> I
```

```mermaid
sequenceDiagram
  participant A as Server Action
  participant J as lib/jobs sendEvent
  participant V as event schema registry
  participant I as Inngest client
  participant L as logger
  A->>J: sendEvent({ name, data })
  J->>V: parse(name, data)
  alt unknown or invalid
    J->>L: warn job.send.rejected
    J-->>A: Err(job_invalid_payload)
  else valid
    J->>I: send
    J->>L: info job.send.succeeded (traceId, spanId)
    J-->>A: Ok
  end
```

## 5. Security and audit plan

No auth, RLS or data model changes. It touches secrets, logs and the outbound email and event paths, so the audit applies.

### 5.1 Threat model (STRIDE)

| ID | Threat | Vector | Mitigation | Test that proves it |
|---|---|---|---|---|
| T-1 | Information disclosure | personal data (name, email, phone, address, card or account number, description) or secrets in `data` or `message` of a log line | ids-only convention enforced by the `data` type, key and value redaction, no free text from users in `message` | `redact.test.ts` (R-9) and the layer tests |
| T-2 | Information disclosure | server secrets bundled to the browser through `src/lib` | layers `server-only`; only `browser.ts` is client-safe and reads only `NEXT_PUBLIC_*` | lint rule test + `pnpm build` check |
| T-3 | Tampering | feature bypasses a layer and calls the SDK, skipping validation and redaction | `tool-only-in-layer` | graph and ESLint fixture tests (R-1, R-2) |
| T-4 | Tampering | header injection through `to` or `subject` | Zod: single-line `subject`, valid emails only | `email.test.ts` |
| T-5 | Spoofing | forged event on behalf of another workspace via `sendEvent` | event schemas require `workspaceId` and the caller fills it from `ctx`; unknown names rejected | `jobs.test.ts` (R-5) |
| T-6 | Repudiation | actions without an actor in logs | `actor` required by type | type test |

### 5.2 Data and privacy
No new personal data stored. Logs carry opaque ids only (`userId`, `workspaceId`, `walletId`, ...): never a name, email, card or account number or description (amounts and balances tied to an id are fine), which also keeps logs usable for debugging by the team; emails are sent to the recipient the caller names (data minimization: no balances in subject, per existing rules). New secrets: `RESEND_API_KEY`, `INNGEST_SIGNING_KEY`, `INNGEST_EVENT_KEY`; never `NEXT_PUBLIC_*`.

### 5.3 Review focus
- R-1 · the redaction function and its tests: nested objects and arrays, keys in different cases, card and account numbers with spaces or dashes, emails inside strings, and `message` text built from user input.
- R-2 · the `shared-is-domain-free` exception is as narrow as stated and cannot be widened by a glob.
- R-3 · `serverExternalPackages` and the absence of `pino` in client bundles.

### 5.4 Security review checklist (static)
- S-1 · no `NEXT_PUBLIC_` variable holds a secret; `env.ts` marks the new ones server-only.
- S-2 · layers never log the recipient, subject or body of an email, or raw provider errors.
- S-3 · no direct `resend`, `@supabase/*`, `pino` or `@opentelemetry/*` import outside the layers (grep).
- S-4 · `console.*` absent from `src` outside tests.
- S-5 · no call site puts a name, email, phone, address, card or account number or description in `data` or `message`; they pass ids.

### 5.5 Pentest scenarios (dynamic)

| ID | Surface | Attack | Expected result |
|---|---|---|---|
| P-1 | `sendMail` | `subject` with CRLF and extra headers | rejected by validation, nothing sent (fake) |
| P-2 | `sendEvent` | event name not in the registry; payload missing `workspaceId` | `Err`, nothing sent |
| P-3 | Built client bundle | search the `.next/static` output for `RESEND_API_KEY` values and `pino` | not found |

## 6. Implementation plan

### Delivery

- **Mode:** feature PR + small PRs
- **Feature branch:** `refactor/adr-0002-tool-layers`

| Small PR | Phase | Scope | Depends on | Estimated size |
|---|---|---|---|---|
| `refactor/adr-0002-tool-layers-p1-rules` | 1 | architecture fixtures and tests, dependency-cruiser and ESLint rules, `no-console`, `require-server-only` paths | none | ~300 lines |
| `refactor/adr-0002-tool-layers-p2-logger` | 2 | env, logger, redaction, trace ids, fake, `next.config.ts` | p1 | ~350 lines |
| `refactor/adr-0002-tool-layers-p3-email-jobs` | 3 | email and jobs layers, fakes, env | p2 | ~350 lines |
| `refactor/adr-0002-tool-layers-p4-supabase` | 4 | server and browser clients | p1 | ~150 lines |

### Phase 1 · Enforcement
Goal: the rules fail the build when broken. Covers: R-1, R-2, R-3, R-10 (graph exception), R-12 (docs match).

- [x] `qa` · red fixtures and cases in `tests/architecture/` (SDK imports from a feature, action, component, `console.log`, layer without `server-only`)
- [x] `backend` · dependency-cruiser `tool-only-in-layer` and the `shared-is-domain-free` exception
- [x] `backend` · ESLint `no-restricted-imports` groups, `no-console`, `require-server-only` paths
- [x] `staff` · docs aligned; small PR merged

### Phase 2 · Structured logger
Goal: a typed logger with redaction and trace ids. Covers: R-7, R-8, R-9, R-10, R-11.

- [x] `qa` · red tests (shape, level filter, redaction, null trace ids, fake)
- [x] `observability` · `src/server/observability/*`, `pino`, `@opentelemetry/api`, env variables, `next.config.ts`
- [x] `staff` · small PR merged

### Phase 3 · Email and jobs layers
Goal: `sendMail` and `sendEvent` behind validated, faked layers. Covers: R-4, R-5, R-10, R-11.

- [x] `qa` · red tests (validation, `Result` mapping, no recipient in logs, unknown event)
- [x] `backend` · `src/lib/email`, `src/lib/jobs`, `resend`, `inngest`, env variables
- [x] `staff` · small PR merged

### Phase 4 · Supabase layer
Goal: one place for Supabase clients. Covers: R-6, R-10.

- [x] `qa` · red tests (server-only on the server factory, browser factory client-safe by graph test)
- [x] `backend` · `src/lib/supabase/{server,browser}.ts`; ADR-0001 phase 0 consumes them
- [x] `staff` · small PR merged

### Final phase · Verification
- [x] `staff` · every to-do checked; docs and rules consistent (R-12); `pnpm check`, `pnpm test`, `pnpm build` green
- [x] `auditor` · review, security and pentest against section 5: zero open Blocking/Critical/High
- [ ] `staff` · feature PR marked ready for review

## 7. Test plan (TDD)

| Phase | Req | Level | Test file | Scenario | Status |
|---|---|---|---|---|---|
| 1 | R-1 | arch | `tests/architecture/dependency-graph.test.mjs` | `resend`, `@supabase/*`, `inngest` imported from a feature, action and component are violations; the layer files and Inngest function paths are not | green |
| 1 | R-1, R-2 | arch | `tests/architecture/eslint-rules.test.mjs` | same cases fail `no-restricted-imports`; `pino` and `@opentelemetry/*` outside observability fail | green |
| 1 | R-3 | arch | `tests/architecture/eslint-rules.test.mjs` | `console.log`, `console.warn` and `console.error` in `src` fail; in `*.test.ts` they pass | green |
| 1 | R-10 | arch | `tests/architecture/dependency-graph.test.mjs` | `src/lib/email` importing `src/server/env.ts` passes; `src/lib/money.ts` importing `src/server/env.ts` fails | green |
| 1 | R-11 | arch | `tests/architecture/eslint-rules.test.mjs` | a layer file without `server-only` fails, `browser.ts` is exempt | green |
| 2 | R-7 | unit | `src/server/observability/logger.test.ts` | one JSON line with every field; `id` unique; missing `message` fails typecheck (`expectTypeOf`) | green |
| 2 | R-8 | unit | `src/server/observability/trace.test.ts` | inside a span `traceId` and `spanId` are set; outside, `null` | green |
| 2 | R-9 | unit | `src/server/observability/redact.test.ts` | personal keys (`name`, `email`, `phone`, `address`, `cpf`, `cardNumber`, `accountNumber`, `description`) and secret keys are redacted at any depth, in arrays and in any letter case | green |
| 2 | R-9 | unit | `src/server/observability/redact.test.ts` | an email or a 11+ digit number (card, account, document, with spaces or dashes) inside a string value is scrubbed | green |
| 2 | R-9 | unit | `src/server/observability/redact.test.ts` | `userId`, `workspaceId`, `walletId`, other `*Id` values, `amount` and `balance` pass through unchanged | green |
| 2 | R-9 | type | `src/server/observability/logger.test.ts` | `data` accepts ids, numbers and booleans; a string-valued `name` or `email` key fails the type check (`expectTypeOf`) | green |
| 2 | R-10 | unit | `src/server/env.test.ts` | new variables validated; missing required one lists names only | green |
| 2 | R-11 | unit | `src/server/observability/fake.test.ts` | the fake collects entries in order | green |
| 3 | R-4 | unit | `src/lib/email/index.test.ts` | invalid email and CRLF subject rejected; provider failure returns `Err`; no recipient in logs | green |
| 3 | R-5 | unit | `src/lib/jobs/index.test.ts` | unknown event and invalid payload rejected before sending; valid event sent once | green |
| 3 | R-11 | unit | `src/lib/email/fake.test.ts`, `src/lib/jobs/fake.test.ts` | fakes record calls | green |
| 4 | R-6 | arch | `tests/architecture/dependency-graph.test.mjs` | `browser.ts` has no `server-only` and imports no server code | green |
| all | R-12 | check | `pnpm check` | docs claims match rules (reviewed in the final phase) | green |

## 8. Observability
The logger is the observability surface itself. Layer signals: `info` `email.send.succeeded` and `job.send.succeeded`, `warn` `*.rejected`, `error` `*.failed`, each with `context` `lib.email` or `lib.jobs`, no recipient, subject or payload in `data`. Alerts and dashboards: N/A until a log pipeline exists.

### 8.5 Privacy checks
Redaction tests (R-9), the type test that steers `data` to ids, and the layer tests that assert no recipient, subject or body in the captured entries. A log line is allowed to say *who* (ids) and *what happened* (`action`), never *what the data was*.

## 9. Rollout and rollback
Nothing is deployed behavior. Phase 1 is safe to merge first: it only adds rules that no existing code violates. Roll back by reverting a small PR; layers have no callers until a feature adopts them.

## 10. Consequences

- **Positive:** vendors swap in one place, tests stay vendor-free, logs are uniform and trace-correlated.
- **Negative:** one more layer to learn; the `src/lib` meaning widens (layers are server-only); a deliberate import exception into `src/server`.

## Open questions

1. **ADR-0001 overlap (assumed answer: this ADR wins).** ADR-0001 plans `src/server/supabase/*` and a p5 logger. This ADR moves the Supabase clients to `src/lib/supabase` and owns the logger. ADR-0001's phase 0 should then wait for this ADR's phase 4 (or consume it). Confirm the order.
2. **`sendEvent` registry (assumed):** the default instance receives its registry from `src/server/inngest/registry.ts`, so `src/lib/jobs` imports no feature. Confirm or prefer another way to supply the event schemas.
3. **Env variable names (assumed)** as listed in section 2.
4. **Log retention and shipper** are out of scope; stdout JSON only.
