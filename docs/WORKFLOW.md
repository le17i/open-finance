# Development workflow · Open Finance

Every feature is driven by the **`staff` agent**, from an approved spec to an open pull request. The staff agent plans, delegates to the specialist agents and verifies; it does not skip gates.

```
SPEC ──► ADR (Draft) ──► human approval ──► ADR (Accepted) ──► DRAFT PR with the ADR
                                                                   │
  ┌──────────────────────────────────────────── for each ADR phase ┘
  ▼
  QA red tests ──► BACKEND ──► MCP + FRONTEND ──► OBSERVABILITY ──► to-dos checked
  ▲                                                                       │
  └───────────────────────────────────────────────────────── next phase ◄ ┤
                                                                          │ all phases done
                                                                          ▼
                                               ADR fully implemented ──► project checks (lint, typecheck, tests)
                                                                          │
                              findings? back to QA (red test first) ◄── AUDIT (review + security + pentest)
                                                                          │ verdict: pass
                                                                          ▼
                                                                      PR READY FOR REVIEW ──► human merge
```

| # | Step | Owner | Input | Output | Gate |
|---|---|---|---|---|---|
| 1 | Spec | Human (product), using `/write-spec` | idea | spec in Linear (`docs/specs/_TEMPLATE.md`) | spec checklist, section 14 |
| 2 | ADR draft | `staff` (consults `backend`, `mcp`, `frontend`, `observability`, `qa` as needed) | spec in `Ready for ADR` | `docs/adr/NNNN-<slug>.md` with status `Draft`: decision, MCP tools (new or extend existing, from the spec's goals and behavior), security and audit plan, observability (signals, product metrics, alerts, dashboards) (threats, review focus, security checklist, pentest scenarios), implementation plan, TDD plan, phases with to-dos | complete per the ADR checklist |
| 3 | ADR approval | Human | `Draft` ADR | status `Accepted` | explicit human approval; no code before this |
| 3b | Draft PR | `staff` | accepted ADR | **draft** PR containing the ADR (`📝 docs(adr): ...` commit), body from the PR template; all implementation commits land on it | PR title passes commitlint |
| 4 | Implementation, per phase | `staff` coordinating specialists | accepted ADR | code, tests and checked to-dos for the phase | see 4a to 4e |
| 4a | Tests (red) | `qa` | the phase's TDD plan | failing tests, one per AC/BR in the phase | tests fail **only** for the right reason |
| 4b | Backend | `backend` | red tests | data layer (schema, migrations, RLS), authentication and authorization, Server Actions, service functions, Inngest, Resend | backend tests green |
| 4c | MCP | `mcp` | red tests + backend services | MCP tools from ADR section 4.4 (new or extended), `docs/mcp/TOOLS.md` updated | MCP tests green |
| 4d | Frontend | `frontend` | red tests + backend contracts | UI, UX, forms, accessibility | component and E2E tests green |
| 4e | Observability | `observability` | green phase + ADR section 8 | logs, spans, metrics, error reporting, alerts and dashboards for the phase's surfaces | observability tests green, no PII in telemetry |
| 5 | ADR conformance | `staff` | all phases done | every to-do in the ADR checked; no deviation from the ADR | 100% of to-dos checked, every AC/BR mapped to a green test |
| 6 | Project checks | `staff` | finished code | output of `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:db`, `pnpm e2e` and the `check:*` scripts | all green |
| 7 | Audit | `auditor` | ADR section 5, full diff, running build | one report: code review, security review, pentest | verdict **pass**: zero open Blocking, Critical or High findings |
| 8 | Ready for review | `staff` | green checks, clean audit | draft PR body completed (template sections, AC → test mapping, audit report) and marked **ready for review** | — |
| 9 | Merge | Human | PR (from `.github/PULL_REQUEST_TEMPLATE.md`) with green gates | squash commit on `main`, release by semantic-release | PR title passes commitlint |

Findings from step 7 go back to step 4: `qa` writes a red test that proves the finding, the owning specialist fixes it, then steps 5 to 7 run again. No fix without a test that proves it.

The audit always follows the plan the `staff` agent wrote in ADR section 5, plus the auditor's baseline checklists. Pentests run only against localhost or this project's previews, never production.

## TDD rules (mandatory)

1. **No production code without a failing test first.** The PR history must show the test commit before the implementation commit (`✅ test(<feature>): ...` → `✨ feat(<feature>): ...`, see `docs/COMMITS.md`).
2. **One test per acceptance criterion and per business rule**, traceable by id in the test name: `it('AC-2: shows the closed credit card statement', ...)`.
3. **Pyramid:**
   - Unit (Vitest): pure business rules, Zod schemas, money calculations.
   - Integration (Vitest + local Supabase Postgres): Server Actions, Drizzle queries, Inngest functions (with `@inngest/test`), MCP tools.
   - Database (pgTAP, `supabase test db`): every RLS policy, with a positive and a negative case (user B cannot access user A's data).
   - E2E (Playwright): critical flows from the spec, one happy path and one error path per story.
4. **Forbidden:** skipping, `.only`/`.skip`, or deleting a test to make CI pass.
5. Mock only external edges (Resend, LLM provider, clock). The database and RLS are tested for real.
6. Minimum line coverage in `src/modules/**`: 90%. Coverage does not replace the AC → test mapping.

## Linters and checks that enforce the standard

| Tool | What it enforces |
|---|---|
| `tsc --noEmit` (strict) | types |
| ESLint (`eslint-plugin-boundaries`, `no-restricted-imports`, `check-file`) | modules import only lower modules' public doors; `drizzle-orm` only in `queries.ts`; admin db only in jobs; `"use server"` only in `actions.ts`; kebab-case files |
| `dependency-cruiser` (CI) | no cycles, no upward or private imports; publishes the module graph SVG |
| Prettier | formatting |
| `drizzle-kit check` | schema and migrations are consistent |
| `supabase db lint` | SQL and RLS issues |
| `check:adr` script | every PR that creates `src/modules/<x>` references an `Accepted` ADR |
| `check:readme` script | every folder in `src/modules/*` has a README.md |
| `check:ac-coverage` script | every `AC-n` in the ADR appears in some test name |
| gitleaks / `pnpm audit` | secrets and vulnerable dependencies |
| commitlint (`commitlint-config-gitmoji`) | commit messages (husky `commit-msg` hook) and PR titles (CI) follow `docs/COMMITS.md` |

The three `check:*` scripts still need to be written. They can be the first platform feature to go through this workflow.

## Commits, pull requests and releases

- **Commits:** `<gitmoji> <type>(<scope>): <subject>`, full rules in [`docs/COMMITS.md`](COMMITS.md). Each workflow step commits with the matching gitmoji: ✅ `test` for red tests, ✨ `feat` / 🐛 `fix` for green code, ♻️ `refactor` for refactor, 📝 `docs` for specs/ADRs/READMEs.
- **Pull requests:** body from [`.github/PULL_REQUEST_TEMPLATE.md`](../.github/PULL_REQUEST_TEMPLATE.md), guidance in [`docs/PULL_REQUESTS.md`](PULL_REQUESTS.md). The `staff` agent opens a draft PR with the ADR at step 3b and completes every section at step 8; the `qa` coverage checklist and the `auditor` report are linked in the checklist.
- **Releases:** squash merge to `main` → semantic-release reads the gitmoji of the squash commit (the PR title) → 💥 major, ✨ minor, 🐛 🚑️ 🔒️ ⚡️ patch, anything else no release.

## Folder conventions

The code layout, module anatomy, module graph, tenancy and naming rules are in [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) (decided in ADR-0001). In short:

```
src/
  app/              # Next.js routes (thin, compose modules' public doors)
  modules/<m>/      # one business module: README, public doors, service, queries, actions, mcp, jobs, UI, tests
  db/schema/        # Drizzle schemas, one file per module
  server/           # server-only infrastructure (db + withUserDb, auth/Ctx, inngest, mcp, resend)
  lib/              # pure shared utilities (money, dates, Result)
  components/ui/    # shadcn
supabase/
  migrations/
  tests/            # pgTAP
e2e/                # Playwright
docs/               # specs, adr, mcp, templates, ARCHITECTURE.md
.claude/agents/     # specialist agents
.github/            # PR template, workflows
```

## Running the loop with the agents

Subagents cannot start other subagents, so the `staff` agent must run as the **main** agent, not as a subagent:

```bash
claude --agent staff
```

> "Implement SPEC-012"

The `staff` agent drafts the ADR and **stops** for human approval. Once the ADR is `Accepted`, ask it to continue: it opens a draft PR with the ADR, runs every phase through `qa` → `backend` → `mcp` / `frontend` → `observability`, checks the to-dos, runs the project checks, calls `auditor`, loops on findings, and marks the PR ready for review. It stops again only for a decision the ADR does not cover, or for the merge.
