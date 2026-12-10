# Development workflow · Open Finance

Every feature follows the same loop. Each step has an owner (human or agent), an input, an output and a gate that must pass before the next step.

```
SPEC (Linear) ──► ADR (repo) ──► RED TESTS ──► GREEN IMPLEMENTATION ──► REFACTOR
                                                                           │
      ◄── back to the failing step ◄── PENTEST ◄── SECURITY ◄── QA REVIEW ◄┘
```

| # | Step | Owner | Input | Output | Gate |
|---|---|---|---|---|---|
| 1 | Spec | Human (product), using `/write-spec` | idea | spec in Linear (`docs/specs/_TEMPLATE.md`) | spec checklist, section 14 |
| 2 | ADR | `backend` + `frontend` | spec in `Ready for ADR` | `docs/adr/NNNN-<slug>.md` with status `Proposed` | `security` and `qa` review, human approval → `Accepted` |
| 3 | Tests (red) | `qa` | accepted ADR, section 6 | failing tests, one per AC/BR | `pnpm test` fails **only** on the new tests, for the right reason |
| 4 | Implementation (green) | `backend` / `frontend` | red tests | minimum code to pass | all tests green, lint and typecheck clean |
| 5 | Refactor | implementer | green code | clean code + updated feature README | tests stay green |
| 6 | QA review | `qa` | PR | AC → test coverage report | every AC covered, README up to date |
| 7 | Security review | `security` | PR | report (critical/high/medium/low) | zero open critical or high |
| 8 | Pentest | `pentest` | build running locally / on a preview | report of reproducible findings | zero open critical or high |
| 9 | Merge | Human | PR (from `.github/PULL_REQUEST_TEMPLATE.md`) with green gates | squash commit on `main`, release by semantic-release | PR title passes commitlint |

Findings from steps 6 to 8 become new tests first (red) and only then get fixed. No fix without a test that proves it.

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
6. Minimum line coverage in `src/features/**`: 90%. Coverage does not replace the AC → test mapping.

## Linters and checks that enforce the standard

| Tool | What it enforces |
|---|---|
| `tsc --noEmit` (strict) | types |
| ESLint (+ `eslint-plugin-boundaries`) | a feature does not import another feature's internals; `db` is only accessed through `queries.ts`/`actions.ts` |
| Prettier | formatting |
| `drizzle-kit check` | schema and migrations are consistent |
| `supabase db lint` | SQL and RLS issues |
| `check:adr` script | every PR that creates `src/features/<x>` references an `Accepted` ADR |
| `check:readme` script | every folder in `src/features/*` has a README.md |
| `check:ac-coverage` script | every `AC-n` in the ADR appears in some test name |
| gitleaks / `pnpm audit` | secrets and vulnerable dependencies |
| commitlint (`commitlint-config-gitmoji`) | commit messages (husky `commit-msg` hook) and PR titles (CI) follow `docs/COMMITS.md` |

The three `check:*` scripts still need to be written. They can be the first platform feature to go through this workflow.

## Commits, pull requests and releases

- **Commits:** `<gitmoji> <type>(<scope>): <subject>`, full rules in [`docs/COMMITS.md`](COMMITS.md). Each workflow step commits with the matching gitmoji: ✅ `test` for red tests, ✨ `feat` / 🐛 `fix` for green code, ♻️ `refactor` for refactor, 📝 `docs` for specs/ADRs/READMEs.
- **Pull requests:** body from [`.github/PULL_REQUEST_TEMPLATE.md`](../.github/PULL_REQUEST_TEMPLATE.md), guidance in [`docs/PULL_REQUESTS.md`](PULL_REQUESTS.md). The implementer opens the PR after step 5 and fills in every section; `qa`, `security` and `pentest` link their reports in the checklist.
- **Releases:** squash merge to `main` → semantic-release reads the gitmoji of the squash commit (the PR title) → 💥 major, ✨ minor, 🐛 🚑️ 🔒️ ⚡️ patch, anything else no release.

## Folder conventions

```
docs/
  specs/         # optional copy of specs (Linear is the source)
  adr/           # numbered ADRs, immutable once accepted
  templates/
src/
  app/           # Next.js routes (thin, delegate to features)
  features/<f>/  # code, tests and README for each feature
  db/schema/     # Drizzle schemas
  lib/           # shared utilities (money, auth, supabase client)
supabase/
  migrations/
  tests/         # pgTAP
e2e/             # Playwright
.claude/agents/  # specialist agents
.github/
  PULL_REQUEST_TEMPLATE.md
  workflows/     # commitlint (PR title), release (semantic-release)
```

## Running the loop with the agents

In Claude Code, ask the main agent to drive a spec:

> "Implement SPEC-012 following docs/WORKFLOW.md"

The main agent delegates each step to its owning subagent (`backend`, `frontend`, `qa`, `security`, `pentest`), stops at each gate that needs a human (ADR acceptance and merge), and repeats steps 3 to 8 until no critical or high findings remain.
