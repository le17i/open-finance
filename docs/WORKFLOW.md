# Development workflow · Open Finance

Every feature is driven by the **`staff` agent**, from an approved spec to an open pull request. The staff agent plans, delegates to the specialist agents and verifies; it does not skip gates.

```
SPEC ──► [DESIGN, manual, features with UI] ──► FEATURE PR (draft) ──► ADR (Draft) ──► human approval ──► ADR (Accepted), same PR
                                                                   │
  ┌──────────────────────────────────────────── for each ADR phase ┘
  ▼
  QA red tests ──► BACKEND ──► MCP + FRONTEND ──► OBSERVABILITY ──► SMALL PR ──► human review
  ▲                                                                                      │
  └──────────────────────────────── next phase ◄── merged into the feature PR ◄──────────┘
                                                                          │ all phases done
                                                                          ▼
                                               ADR fully implemented ──► project checks (lint, typecheck, tests)
                                                                          │
                              findings? back to QA (red test first) ◄── AUDIT (review + security + pentest)
                                                                          │ verdict: pass
                                                                          ▼
                                                                      FEATURE PR READY ──► human merge
```

| # | Step | Owner | Input | Output | Gate |
|---|---|---|---|---|---|
| 1 | Spec | Human (product), using `/write-spec` | idea | spec per [`docs/SPEC_SOURCES.md`](SPEC_SOURCES.md): in `repo` mode `docs/specs/SPEC-NNN-<slug>.md` on `feat/<feature>` with a **draft PR** opened right away; in `linear` mode the spec in Linear (`docs/specs/_TEMPLATE.md`) | spec checklist, section 14 |
| 1b | Design (features with a web UI) | Human, calling `/write-design <id>` **manually** after the spec is written | spec in `Ready for ADR`: the spec branch (`repo`) or a Linear id (`linear`) | a **prototype** in Claude Design (one artboard per screen, full navigation, mock data, on the Open Finance design system) and a **handoff** from `docs/designs/_TEMPLATE.md` (screens, flows, states, shadcn components, forms, copy, accessibility, Mermaid flows) with `mock-data.json` and the exported artboards. `repo`: `docs/designs/SPEC-NNN-<slug>/` on the spec's branch, linked in the draft PR; `linear`: a Linear document attached to the issue | handoff checklist, section 12, and the human's review of the prototype. Optional: skipped when the feature has no UI. `staff` and `/write-spec` never start it |
| 2 | ADR draft | `staff` (consults `backend`, `mcp`, `frontend`, `observability`, `qa` as needed) | spec in `Ready for ADR`: the spec PR/branch (`repo`) or a Linear id such as `staff LIN-123` (`linear`), plus the design if step 1b was done | `docs/adr/NNNN-<slug>.md` with status `Draft`, committed on the feature branch (in `linear` mode `staff` creates the branch and opens the draft PR here): decision, MCP tools (new or extend existing, from the spec's goals and behavior), security and audit plan, observability (signals, product metrics, alerts, dashboards) (threats, review focus, security checklist, pentest scenarios), implementation plan, TDD plan, phases with to-dos, Mermaid diagrams for the data model, flows and statuses (`docs/DIAGRAMS.md`) | complete per the ADR checklist |
| 2b | Technical ADR (work with no product behavior: refactor, tooling, logger, infrastructure) | Human, calling `/write-adr <idea>` **manually**; replaces steps 1 and 2 | idea | `docs/adr/NNNN-<slug>.md` with status `Draft` and `Type: technical` (problem, goals, requirements `R-n`, design, plan, test plan, phases), on `<type>/adr-NNNN-<slug>` with a draft PR | complete per the ADR checklist. `staff` and `/write-adr` never start each other |
| 3 | ADR approval | Human | `Draft` ADR | status `Accepted` | explicit human approval; no code before this |
| 3b | Feature PR | `staff` | accepted ADR | the **draft** feature PR (`feat/<feature>` → `main`) already exists (opened with the spec in `repo` mode, with the Draft ADR in `linear` mode) and now holds the accepted ADR (`📝 docs(adr): ...` commit); `staff` updates its body (ADR link, phases, small PR list). It collects the small PRs; no implementation is pushed to it directly | PR title passes commitlint |
| 4 | Implementation, per phase | `staff` coordinating specialists | accepted ADR | code, tests and checked to-dos for the phase, delivered as one or more **small PRs** | see 4a to 4f |
| 4a | Tests (red) | `qa` | the phase's TDD plan, and the design's states when one exists | failing tests, one per AC/BR in the phase | tests fail **only** for the right reason |
| 4b | Backend | `backend` | red tests | data layer (schema, migrations, RLS), authentication and authorization, Server Actions, service functions, Inngest, Resend | backend tests green |
| 4c | MCP | `mcp` | red tests + backend services | MCP tools from ADR section 4.4 (new or extended), `docs/mcp/TOOLS.md` updated | MCP tests green |
| 4d | Frontend | `frontend` | red tests + backend contracts + the design, when one exists | UI, UX, forms, accessibility, matching the design's screens, states and components | component and E2E tests green |
| 4e | Observability | `observability` | green phase + ADR section 8 | logs, spans, metrics, error reporting, alerts and dashboards for the phase's surfaces | observability tests green, no PII in telemetry |
| 4f | Small PR | `staff` | green phase slice | small PR (`feat/<feature>-p<N>-<slug>` → `feat/<feature>`), about 400 changed lines at most, one concern, red-test commit before the implementation commit; a human reviews and merges it into the feature PR | checks green on the small PR; the feature PR's to-dos updated |
| 5 | ADR conformance | `staff` | all phases done | every to-do in the ADR checked; no deviation from the ADR | 100% of to-dos checked, every AC/BR mapped to a green test |
| 6 | Project checks | `staff` | finished code | output of `pnpm check`, `pnpm test`, `pnpm test:db`, `pnpm e2e` and the `check:*` scripts | all green |
| 7 | Audit | `auditor` | ADR section 5, full diff, running build | one report: code review, security review, pentest | verdict **pass**: zero open Blocking, Critical or High findings |
| 8 | Ready for review | `staff` | all small PRs merged, green checks, clean audit | feature PR "Phases" table completed (every small PR with its status, audit report link) and marked **ready for review** | — |
| 9 | Merge | Human | feature PR (from `.github/PULL_REQUEST_TEMPLATE/feature.md`) with green gates | squash commit on `main`, release by semantic-release | PR title passes commitlint |

## Gates

A gate is a named point where a human decides. Every other step runs without waiting for a human.

| Gate | Where | Who decides | What they review | Allowed answers |
|---|---|---|---|---|
| `spec-approval` | after step 1 | product owner | the spec (checklist in section 14) | approve (`Ready for ADR`) or revise |
| `design-review` | after step 1b, when a design exists | product owner | the prototype and handoff | approve or revise |
| `adr-approval` | step 3 | human reviewer | the Draft ADR | approve (`Accepted`) or revise; no code before this |
| `phase-review` | step 4f | human reviewer | one small PR | merge, or request changes |
| `audit-verdict` | step 7 | `auditor`, then a human reads the report | zero open Blocking, Critical or High findings | pass, or findings go back to step 4 |
| `final-merge` | step 9 | human reviewer | the feature PR | squash merge, or request changes |

A dev agent never decides a gate on its own, and a change that gives a dev agent new tools or reach to user data is approved by a human in its pull request (see [`docs/agents/README.md`](agents/README.md)).

## Lighter paths

The full flow is the default. These cases skip steps; `staff` names the path it takes in its first report, and a human can overrule it.

| Case | Skipped | Still required |
|---|---|---|
| No web UI | 1b (design), ADR section 4.5 as `N/A` | everything else |
| Technical work, no product behavior | steps 1 and 1b | a technical ADR (step 2b), then steps 3 to 9 |
| Bug fix with a known cause and no schema, API or RLS change | steps 1 to 3 (no spec, no ADR) | a failing test first, a small PR, `pnpm check`, `phase-review`; the audit only if it touches auth, RLS, secrets or financial data |
| Change to dev agents, skills or this workflow | steps 1 to 9 | an Agent Record ([`docs/agents/README.md`](agents/README.md)) and normal pull request review |
| Wording fix in a doc or agent file | everything | a normal pull request |

If a bug fix turns out to need a schema, API or RLS change, stop and use the full flow.

## What each stage consumes and produces

| Stage | Consumes | Produces (and where) |
|---|---|---|
| Spec | idea | `docs/specs/SPEC-NNN-<slug>.md` (or Linear) |
| Design | `Ready for ADR` spec | `docs/designs/SPEC-NNN-<slug>/handoff.md`, `mock-data.json` |
| ADR draft | spec, design | `docs/adr/NNNN-<slug>.md` (`Draft`) |
| Red tests | the phase's TDD plan | failing tests, commit `✅ test(...)` |
| Backend, MCP, frontend, observability | red tests, ADR | code, `docs/mcp/TOOLS.md`, the phase's to-dos checked |
| Small PR | green phase slice | PR into the feature branch |
| Project checks | finished code | `pnpm check`, `pnpm test`, `pnpm test:db`, `pnpm e2e` output |
| Audit | ADR section 5, full diff, running build | one audit report, findings with severities |

## Dev agent permissions

Least privilege: each dev agent has only the tools its role needs, set in the `tools` field of its file in `.claude/agents/`. Nobody gets `Edit` or `Write` on files outside their role by habit; the scope column says what each may change. Dev agents never receive production credentials or user data.

| Dev agent | Tools | May change | Must not change |
|---|---|---|---|
| `staff` | Read, Grep, Glob, Edit, Write, Bash, Agent | ADRs, PR bodies, config for the feature; coordinates the others | production code it could delegate; it never sets an ADR to `Accepted` |
| `qa` | Read, Grep, Glob, Edit, Write, Bash | tests and fixtures | production code |
| `backend` | Read, Grep, Glob, Edit, Write, Bash | data layer, migrations, services, Server Actions, jobs | tests it did not receive red, UI |
| `mcp` | Read, Grep, Glob, Edit, Write, Bash | MCP tools, `docs/mcp/TOOLS.md` | services' business rules |
| `frontend` | Read, Grep, Glob, Edit, Write, Bash | UI, forms, components | services, migrations |
| `observability` | Read, Grep, Glob, Edit, Write, Bash | logging, tracing, metrics, alerts | business logic, PII in telemetry |
| `auditor` | Read, Grep, Glob, Bash, Write | its audit report only | production code (reports findings) |

The scope column is a convention enforced by review, not by the tool list: only `auditor` and `staff` differ in `tools`. Tightening it (for example with per-agent path restrictions) is a later Agent Record.

Findings from step 7 go back to step 4: `qa` writes a red test that proves the finding, the owning specialist fixes it (in a small PR into the feature PR), then steps 5 to 7 run again. No fix without a test that proves it.

The audit always follows the plan the `staff` agent wrote in ADR section 5, plus the auditor's baseline checklists. Pentests run only against localhost or this project's previews, never production.

## Changing the agents, skills and workflow

Changes to dev agents, skills, gates, tool permissions, model pins and the workflow itself are not ADRs. They use an **Agent Record** (`docs/agents/records/AGR-NNNN-<slug>.md`, see [`docs/agents/README.md`](agents/README.md)). Terms (dev agent, runtime agent, AI feature, LLM) are defined once in [`docs/ai/GLOSSARY.md`](ai/GLOSSARY.md).

## TDD rules (mandatory)

1. **No production code without a failing test first.** The history of each PR must show the test commit before the implementation commit (`✅ test(<feature>): ...` → `✨ feat(<feature>): ...`, see `docs/COMMITS.md`).
2. **One test per acceptance criterion and per business rule**, traceable by id in the test name: `it('AC-2: shows the closed credit card statement', ...)`.
3. **Pyramid:**
   - Unit (Vitest): pure business rules, Zod schemas, money calculations.
   - Integration (Vitest + local Supabase Postgres): Server Actions, Drizzle queries, Inngest functions (with `@inngest/test`), MCP tools.
   - Database (pgTAP, `supabase test db`): every RLS policy, with a positive and a negative case (user B cannot access user A's data).
   - E2E (Playwright): critical flows from the spec, one happy path and one error path per story.
4. **Forbidden:** skipping, `.only`/`.skip`, or deleting a test to make CI pass.
5. Mock only external edges (Resend, LLM provider, clock). The database and RLS are tested for real.
6. Minimum line coverage in `src/features/**`: 90%. Coverage does not replace the AC → test mapping.

## Linters and checks that enforce the standard

The code rules and the tools that enforce them are listed in [`docs/ARCHITECTURE.md`, section 7](ARCHITECTURE.md#7-what-enforces-this). `pnpm check` runs them all; CI runs `pnpm check` plus `pnpm build` on every PR.

Workflow checks on top of those:

| Tool | What it enforces |
|---|---|
| schema drift test (`src/db/schema/*.int.test.ts`) | the Drizzle schema matches the database built from `supabase/migrations` (migrations are hand-written SQL, see ADR-0001) |
| `supabase db lint` | SQL and RLS issues |
| `check:adr` script | every PR that creates `src/features/<x>` references an `Accepted` ADR |
| `check:ac-coverage` script | every `AC-n` in the ADR appears in some test name |
| gitleaks / `pnpm audit` | secrets and vulnerable dependencies |
| commitlint (`commitlint-config-gitmoji`) | commit messages (husky `commit-msg` hook) and PR titles (CI) follow `docs/COMMITS.md` |

`check:adr` and `check:ac-coverage` still need to be written. They can be the first platform feature to go through this workflow.

## Where the design lives

A feature with a web UI can have a design, made after the spec and before the ADR. The human runs `/write-design SPEC-012` (or `/write-design LIN-123`) by hand; nothing calls it automatically, so a feature without a design still goes through the workflow. It produces a clickable prototype in Claude Design and a handoff that agents implement: `docs/designs/SPEC-NNN-<slug>/handoff.md` with `mock-data.json` and `prototype/` on `feat/<feature>` in `repo` mode, a Linear document attached to the issue in `linear` mode ([`docs/SPEC_SOURCES.md`](SPEC_SOURCES.md)). When it exists, `staff` bases ADR section 4.5 on the handoff, `qa` turns its states into tests, and `frontend` implements it. When the spec has a web UI and no design exists, `staff` says so in its Phase A report and continues. All UI is shadcn with the theme in `src/app/globals.css`, Tailwind for layout, and the app-level patterns in [`docs/DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md); every design starts from the v0 app shell in [`docs/designs/v0-app-shell/`](designs/v0-app-shell/).

## Where the spec lives

`.claude/workflow.json` sets `specSource` to `repo` (default) or `linear`. In `repo` mode `/write-spec` opens the draft feature PR together with the spec and `staff` continues on that branch. In `linear` mode the spec is written in Linear and `staff` starts from its id (`staff LIN-123`), creates the branch and the draft PR, and links them back to the issue. Details and the adapter contract: [`docs/SPEC_SOURCES.md`](SPEC_SOURCES.md).

## Delivering a feature in small PRs

Every feature has one **feature PR** and, when it is complex, several **small PRs** that merge into it. Small PRs keep human review fast; the feature PR is what finally reaches `main`. The rules, branch names and sizes are in [`docs/PULL_REQUESTS.md`](PULL_REQUESTS.md#delivering-a-complex-feature-in-small-prs).

## Commits, pull requests and releases

- **Commits:** `<gitmoji> <type>(<scope>): <subject>`, full rules in [`docs/COMMITS.md`](COMMITS.md). Each workflow step commits with the matching gitmoji: ✅ `test` for red tests, ✨ `feat` / 🐛 `fix` for green code, ♻️ `refactor` for refactor, 📝 `docs` for specs/ADRs/READMEs.
- **Pull requests:** body from [`.github/PULL_REQUEST_TEMPLATE.md`](../.github/PULL_REQUEST_TEMPLATE.md) (the feature PR of a multi-phase feature uses [`.github/PULL_REQUEST_TEMPLATE/feature.md`](../.github/PULL_REQUEST_TEMPLATE/feature.md): feature name, short description, phases with their PRs, spec details, preview link), guidance in [`docs/PULL_REQUESTS.md`](PULL_REQUESTS.md). The draft feature PR exists from the spec (`repo` mode) or from the Draft ADR (`linear` mode); the `staff` agent keeps it up to date at step 3b, delivers every phase as small PRs into it, and completes the feature PR's phases table at step 8; the `qa` coverage checklist and the `auditor` report are linked in the checklist.
- **Releases:** squash merge to `main` → semantic-release reads the gitmoji of the squash commit (the PR title) → 💥 major, ✨ minor, 🐛 🚑️ 🔒️ ⚡️ patch, anything else no release.

## Folder conventions

The code layout, feature anatomy, feature graph and naming rules are in [`docs/ARCHITECTURE.md`](ARCHITECTURE.md); good practices in [`docs/CONVENTIONS.md`](CONVENTIONS.md); business rules in [`docs/DOMAIN.md`](DOMAIN.md). In short:

```
src/
  app/              # Next.js routes (thin, compose features' public doors)
  features/<f>/      # one business feature: README, public doors, service, queries, actions, mcp, jobs, UI, tests
  db/schema/        # Drizzle schemas, one file per feature
  server/           # server-only infrastructure (db + withUserDb, auth/Ctx, inngest, mcp, resend)
  lib/              # pure shared utilities (money, dates, Result)
  components/ui/    # shadcn
supabase/
  migrations/
  tests/            # pgTAP
e2e/                # Playwright
docs/               # ARCHITECTURE, CONVENTIONS, DOMAIN, DESIGN_SYSTEM, specs, designs, adr, mcp, templates
.claude/agents/     # specialist agents
.github/            # PR template, workflows
```

## Running the loop with the agents

Subagents cannot start other subagents, so the `staff` agent must run as the **main** agent, not as a subagent:

```bash
claude --agent staff
```

> "staff SPEC-012"        (repo mode: finds the `feat/spec-012-*` branch `/write-spec` created and its draft PR, continues there)
> "staff ADR-0007"        (technical ADR written with `/write-adr`: finds its branch and draft PR, requires status `Accepted`, then implements)
> "staff LIN-123"          (linear mode: fetches the spec from Linear, creates `feat/lin-123-<slug>` and the draft PR)

`/write-spec` never starts `staff`, and neither starts `/write-design`: the human approves the spec first and, for a feature with UI, calls `/write-design <id>` before `staff <id>`. In `linear` mode `/write-spec` creates no branch or PR; `staff` creates both.

The `staff` agent drafts the ADR on the feature branch and **stops** for human approval. Once the ADR is `Accepted`, ask it to continue: it updates the draft feature PR, runs every phase through `qa` → `backend` → `mcp` / `frontend` → `observability`, opens a small PR per delivery and waits for you to review and merge it into the feature PR, checks the to-dos, runs the project checks, calls `auditor`, loops on findings, and marks the feature PR ready for review. It stops for the review of each small PR, for a decision the ADR does not cover, and for the final merge.

### Models

Each agent and skill pins its model in the `model` frontmatter field, so cost and quality do not depend on the session default.

| Model | Agents and skills | Why |
|---|---|---|
| `opus` | `staff`, `/write-spec`, `/write-design`, `/write-adr` | Planning and judgment: the spec, the UI design, the ADR, the phase plan and the coordination of the specialists. |
| `sonnet` | `qa`, `backend`, `frontend`, `mcp`, `observability`, `auditor` | Well-scoped work against an accepted ADR: tests, implementation, instrumentation and audits. |

Change a model in the file's frontmatter (`opus`, `sonnet`, `haiku` or `inherit`).
