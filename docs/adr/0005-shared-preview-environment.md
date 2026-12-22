# ADR-0005 · Shared preview environment on the Supabase Free plan

> Technical ADR written with `/write-adr`: no spec, no product behavior. Requirements `R-n` in section 1 take the place of AC and BR in the test plan.

| Field | Value |
|---|---|
| Status | Draft |
| Type | technical |
| Date | 2026-12-22 |
| Spec | none (technical) |
| Design | none |
| Feature | `.github/workflows/{ci,preview,preview-cleanup}.yml`, `scripts/preview/`, `supabase/`, `docs/` |
| Supersedes | ADR-0004 (accepted the same day, never merged or run): Supabase preview branches need the Pro plan and the project is on Free |
| Depends on | ADR-0001, ADR-0002 |
| Authors | @le17i (human) · agent: staff |
| Approved by | @, YYYY-MM-DD |

---

## 1. Context

ADR-0004 chose one Supabase preview branch per PR. Supabase branching is not part of the Free plan, and this is an open-source project on Free (2 active projects, paused after 7 days without activity). The owner chose a **shared preview project with one slot**: a second Free project used only for previews, holding one PR at a time.

Everything else from ADR-0004 still holds and is not repeated here: no automatic integrations (no Supabase GitHub integration, no Vercel or host auto-link), migrations and deploys only from GitHub Actions, keys local or in GitHub secrets, Google-only sign-in in production, public repository. The preview policy, gate and workflow shape built for ADR-0004 are reused (see section 6).

Goals: a reviewer opens one stable URL that shows the latest eligible PR on its own migrated and seeded database, at zero cost, and a PR cannot merge when its preview deploy is red.

Requirements (R-1 to R-10 keep the meaning of ADR-0004's R-n where noted; new or changed ones are marked):

- **R-1** The preview database is a dedicated Supabase Free project, reached only with the Supabase CLI from GitHub Actions. No Git integration is configured anywhere.
- **R-2** *(changed)* There is **one preview slot**. A deploy takes the slot, replacing whatever PR held it. Deploys are serialized: two runs never touch the slot at the same time, and a running deploy is never cancelled halfway.
- **R-3** *(changed)* A deploy **resets** the preview database to the PR's `supabase/migrations/` and `supabase/seed.sql` (test-only data). No production data is ever copied.
- **R-4** *(changed)* Closing or merging a PR does not touch the database. The sticky comment of the PR (R-9) says its preview is gone. There is no sweeper and no cap, because nothing is billed per preview.
- **R-5** *(new)* **Safety guard.** The reset runs only when the target database is empty or carries the preview marker (a row in `public.preview_environment` written by the seed), and the target project ref differs from the optional `PRODUCTION_PROJECT_REF` variable. Otherwise the deploy fails before changing anything.
- **R-6** Secrets are read only from the protected `preview` GitHub environment, never for fork PRs, never with `pull_request_target`, never printed.
- **R-7** Preview Auth uses seeded email and password test users with sign-up disabled, and site and redirect URLs set to the stable preview URL. Because the URL and the project are fixed, Google sign-in could be registered once later (open question 3).
- **R-8** The app preview is built and deployed by the same workflow under one **stable URL** (an alias that always points to the slot holder), behind one script (`scripts/preview/deploy-app`).
- **R-9** One sticky PR comment per PR with the preview URL, the MCP URL and the state: creating, ready (holds the slot), superseded by PR #N, failed, closed. When a PR takes the slot, the previous holder's comment is edited to "superseded". No keys in comments.
- **R-10** A runbook (`docs/PREVIEWS.md`) lists the one-time manual setup and how to retake the slot.
- **R-11** *(kept)* Preview policy: base `main` plus app paths gets a preview (feature and improvement PRs); phase PRs and docs-only PRs do not; `preview` and `no-preview` labels override; forks never.
- **R-12** *(kept)* Only PRs that are ready for review (not drafts) deploy.
- **R-13** *(kept)* A deploy starts only after every CI job is green.
- **R-14** *(changed)* `preview-gate` is a required check: green when no preview is needed or when this PR's deploy and health check passed; red when they failed. Being **superseded later does not turn the gate red**: the gate verifies the deploy at the time of the PR's last push. To see a superseded PR again, re-run its workflow (a reviewer or `staff` re-runs the `preview` job) to take the slot back.
- **R-15** *(kept)* The MCP route of the preview is checked with the MCP Inspector CLI (`tools/list`) as part of the health check, and the PR comment prints the Inspector commands.
- **R-16** *(new)* A paused project (Free pauses after 7 days idle) is restored automatically at the start of a deploy, and the deploy waits until it is healthy.

## 2. Decision

We will run previews on **one shared Supabase Free project** and one stable app URL, managed by GitHub Actions.

1. The existing `ci.yml` jobs `preview` and `preview-gate`, and the reusable `preview.yml` (decide, deploy), stay. The `deploy` job now uses `concurrency: preview-slot` (one group for all PRs, no cancel) instead of one group per PR.
2. `deploy` steps: ensure the project is active (restore if paused, R-16) → guard (R-5) → `supabase db reset --remote=<ref>` with the PR's migrations and seed (R-3) → apply the preview Auth config (R-7) → build and deploy the app to the stable alias (R-8) → health check including the Inspector `tools/list` (R-15) → edit comments (R-9).
3. `cleanup` on close edits the comment only (R-4). The `preview-cleanup.yml` workflow, the sweeper, the cap and the branch scripts of ADR-0004 are removed.
4. Hosting target is still the open question 1; the design assumes Vercel deployed from Actions with a token and no Git link (assumed).

```mermaid
flowchart LR
  PR[Eligible PR\nready, CI green] --> Q[preview-slot queue\none deploy at a time]
  Q --> A[restore if paused]
  A --> G[guard: empty or preview marker]
  G --> R[db reset: migrations + seed]
  R --> C[auth config]
  C --> D[deploy app to stable URL]
  D --> H[health check + MCP Inspector]
  H --> M[comment: ready, previous holder superseded]
```

## 3. Alternatives considered

| Option | Pros | Cons | Why not |
|---|---|---|---|
| A (chosen) · Shared Free project, one slot, reset per deploy | Zero cost, fits Free (2 projects), stable URL and one Google redirect, keeps the Actions-only rule, reuses the policy, gate and workflows | Only one PR is live at a time; resetting is destructive (guarded); the Free project pauses | — |
| B · Per-PR Supabase branches (ADR-0004) | True isolation | Needs Pro, billed by usage | Not on the Free plan |
| C · Ephemeral stack in the CI runner with a tunnel | Free, isolated per PR | URL dies with the job, third-party tunnel, flaky for review sessions | Poor reviewer experience |
| D · Schema per PR in one project | Several PRs live at once | Auth and RLS are project-wide; migrations are written for `public` | Too invasive |
| E · No hosted previews | Nothing to run | No URL for review or pentest | Does not meet the goal |

## 4. Technical design

### 4.1 Data model (Drizzle + Supabase Postgres)
New table in the seed only (not a product table): `public.preview_environment (id int primary key, note text)` with one row. It marks a database as a preview and is created by `supabase/seed.sql` (outside `supabase/migrations`, so it never reaches production). RLS enabled with no policies (no API access).

### 4.2 Contracts (Zod)
`scripts/preview/config.mjs` (exists) validates the PR facts. New: the project ref and the database URL are validated before any call (ref is 20 lowercase letters; the URL is never printed).

### 4.3 Backend
- **Scripts** (reused: `should-preview`, `config`, `gate`, `decide`; new: `slot-guard`, `ensure-active`, `reset`, `comment`, `mcp-check`, `deploy-app`; removed: `branch-name`, `cap`, `sweep`, `branches`, `provision`, `cleanup`).
- **Slot guard** (R-5): `psql` against the preview database URL (`PREVIEW_DB_URL` secret) asks whether the `preview_environment` table exists or the `public` schema has no user tables; the check is a pure function over the query result, unit-tested.
- **Ensure active** (R-16): Supabase Management API `GET /v1/projects/{ref}` for the status and, when paused, `POST /v1/projects/{ref}/restore`, then poll until healthy (endpoints to confirm in the phase 1 spike; the CLI has no unpause command).
- **Reset** (R-3): `supabase db reset --remote=<ref>`; falls back to `--remote=<db url>` if the ref form needs a linked project (confirmed in the spike).
- **Auth config** (R-7): `supabase config push --remote=<ref>` with a preview-only config; sign-up disabled, email and password enabled, URLs set to the stable URL.
- **Secrets** (environment `preview`): `SUPABASE_ACCESS_TOKEN`, `PREVIEW_PROJECT_REF`, `PREVIEW_DB_URL`, `PREVIEW_TEST_USER_PASSWORD`, and the host token and ids once confirmed. Variable (not secret): optional `PRODUCTION_PROJECT_REF`.

### 4.4 MCP
Same as ADR-0004: the MCP route on the stable URL is checked with `npx @modelcontextprotocol/inspector --cli <url>/api/mcp --transport http --method tools/list` (pinned version, token from the preview Auth API, masked). The PR comment prints the web client and CLI commands. Token acceptance is settled in the spike (assumed).

### 4.5 Frontend
N/A: no UI changes. The sign-in page shows the test-user form only when `NEXT_PUBLIC_PREVIEW=true` (assumed).

### 4.6 Diagrams

```mermaid
sequenceDiagram
  participant D as Developer
  participant GH as GitHub
  participant WF as deploy job (slot)
  participant API as Supabase API
  participant DB as Preview DB
  participant H as App host
  D->>GH: push (ready PR)
  GH->>GH: CI jobs green
  GH->>WF: preview job, queue slot
  WF->>API: project status, restore if paused
  WF->>DB: guard (empty or preview marker)
  WF->>DB: db reset (migrations + seed)
  WF->>API: auth config
  WF->>H: deploy to stable URL
  WF->>H: health check + Inspector tools/list
  WF->>GH: comment ready, supersede previous PR
```

```mermaid
stateDiagram-v2
  [*] --> Creating: ready, CI green, policy allows
  Creating --> Ready: reset, deploy, health check pass
  Creating --> Failed: any step fails (gate red)
  Failed --> Creating: new push
  Ready --> Superseded: another PR takes the slot (gate stays green)
  Superseded --> Creating: re-run to retake the slot
  Ready --> Closed: PR closed
  Superseded --> Closed: PR closed
  Failed --> Closed: PR closed
  Closed --> [*]
```

## 5. Security and audit plan

### 5.1 Threat model (STRIDE)

| ID | Threat | Vector | Mitigation | Test that proves it |
|---|---|---|---|---|
| T-1 | Elevation / secret exfiltration | a PR edits the workflow to print the token or DB URL | same-repo PRs only, environment `preview`, no `pull_request_target`, only first-party actions, masked values | architecture tests over the workflows (exist, adapted) |
| T-2 | Tampering / data loss | the reset targets production by mistake | guard R-5: empty or preview marker, plus optional `PRODUCTION_PROJECT_REF` check; the preview project is separate | unit test of the guard; pentest P-5 |
| T-3 | Information disclosure | preview holds real data | seed is test-only, `example.test` addresses, no production data path | seed test (exists) |
| T-4 | Spoofing | public preview URL with password sign-in | sign-up disabled, seeded users only, password from a secret | pentest P-1, P-2 |
| T-5 | Injection | PR text in a shell command | inputs validated with Zod, no event values in `run:` | architecture test (exists) |
| T-6 | Denial of service | many PRs queue on the slot | policy limits eligible PRs, queue keeps the latest pending run | review of the concurrency settings |

### 5.2 Data and privacy
No personal or financial data. Seed users are `example.test`. Secrets listed in 4.3.

### 5.3 Review focus
- R-5 · the guard runs before any destructive command and fails closed.
- R-6 · secrets only in jobs with `environment: preview`; the database URL never printed.
- R-14 · the gate behaves as described when a PR is superseded.

### 5.4 Security review checklist (static)
- S-1 · no `pull_request_target`, `workflow_run` or `secrets: inherit`.
- S-2 · `permissions:` least privilege (`pull-requests: write` only for the comment step).
- S-3 · no step echoes env, uses `set -x`, or uploads keys as artifacts.
- S-4 · only first-party actions.
- S-5 · seed has no real email, name or amount, and creates the preview marker.

### 5.5 Pentest scenarios (dynamic)
Run only against the preview.

| ID | Surface | Attack | Expected result |
|---|---|---|---|
| P-1 | `/auth/v1/signup` | create an account | rejected |
| P-2 | PostgREST | publishable key and user B's JWT select user A's rows | empty (RLS) |
| P-4 | MCP route | no token, then a read-only token calling a write tool | rejected |
| P-5 | Reset script | point `PREVIEW_DB_URL` at a database with user tables and no marker | refuses, nothing changed |

## 6. Implementation plan

Open PRs from ADR-0004 (#59 to #62) are reworked, not discarded: policy, config, gate, decide and the workflow shape stay.

### Delivery

- **Mode:** feature PR + small PRs (feature PR is the draft PR that holds ADR-0004 and this ADR)
- **Feature branch:** `chore/adr-0004-supabase-preview-environments`

| Small PR | Phase | Scope | Depends on | Estimated size |
|---|---|---|---|---|
| `chore/adr-0005-p1-rework-scripts` | 1 | remove branch, cap, sweep, provision, cleanup scripts; add guard and ensure-active with tests | none | ~350 lines |
| `chore/adr-0005-p2-rework-workflows` | 2 | single slot concurrency, new deploy steps, comment-only cleanup, adapted architecture tests | p1 | ~300 lines |
| `chore/adr-0005-p3-app-auth-mcp-docs` | 3 | seed and marker, auth config, app deploy, comment, Inspector check, runbook | p2 | ~350 lines |

### Phase 1 · Scripts
Goal: tested logic for the slot. Covers: R-2, R-5, R-12, R-16.

- [ ] `qa` · red tests for the guard and ensure-active (section 7)
- [ ] `staff` · spike by the owner on the preview project: `db reset --remote`, Management API status and restore, `config push --remote`; record exact commands here
- [ ] `backend` · `slot-guard`, `ensure-active`, `reset`; remove the scripts ADR-0004 needed only for branches
- [ ] `staff` · small PR opened, reviewed and merged

### Phase 2 · Workflows
Goal: one queue, reset on deploy, gate semantics R-14. Covers: R-2, R-4, R-6, R-13, R-14.

- [ ] `qa` · adapt the architecture tests (single `preview-slot` group, no cancel, cleanup comment-only, no sweep)
- [ ] `backend` · rework `preview.yml`, `ci.yml` jobs and remove `preview-cleanup.yml`
- [ ] `staff` · small PR opened, reviewed and merged

### Phase 3 · App, Auth, MCP and docs
Goal: a reviewer opens the stable URL and signs in. Covers: R-3, R-7, R-8, R-9, R-10, R-15.

- [ ] `qa` · red tests for the comment renderer, MCP check and auth config
- [ ] `backend` · seed with marker and test users, auth config, `deploy-app`, `comment`, `mcp-check`
- [ ] `staff` · runbook `docs/PREVIEWS.md` (manual setup, retake the slot), link from `docs/WORKFLOW.md` and `README.md`
- [ ] `staff` · small PR opened, reviewed and merged

### Final phase · Verification
- [ ] `staff` · every to-do checked; diagrams match the workflows
- [ ] `staff` · `pnpm check`, `pnpm test`, `pnpm test:architecture`, `pnpm build` green; a real run by the owner (deploy, supersede, close)
- [ ] `auditor` · review, security and pentest against section 5: zero open Blocking/Critical/High
- [ ] `staff` · feature PR body completed and marked ready for review

## 7. Test plan (TDD)

| Phase | R | Level | Test file | Scenario | Status |
|---|---|---|---|---|---|
| 1 | R-5 | unit | `scripts/preview/slot-guard.test.mjs` | empty database passes; preview marker passes; user tables without marker fail; production ref fails | red |
| 1 | R-16 | unit | `scripts/preview/ensure-active.test.mjs` | active: no restore; paused: restore then wait; restore failure or timeout fails | red |
| 1 | R-11, R-12 | unit | `scripts/preview/should-preview.test.mjs` | kept from ADR-0004 | green |
| 2 | R-2 | architecture | `tests/architecture/preview-workflows.test.mjs` | one `preview-slot` group for all PRs, no cancel | red |
| 2 | R-4 | architecture | same | closing a PR only comments; no sweep workflow | red |
| 2 | R-6 | architecture | same | secrets only with `environment: preview`; no fork runs | green |
| 2 | R-13, R-14 | architecture | same | gate needs CI and preview, always runs | green |
| 2 | R-14 | unit | `scripts/preview/gate.test.mjs` | kept | green |
| 3 | R-3 | unit | `scripts/preview/seed.test.mjs` | seed has marker and only `example.test` emails | red |
| 3 | R-7 | unit | `scripts/preview/auth-config.test.mjs` | sign-up off, email on, URLs from the stable URL | red |
| 3 | R-8 | unit | `scripts/preview/deploy-app.test.mjs` | env vars are preview-project-scoped only | red |
| 3 | R-9 | unit | `scripts/preview/comment.test.mjs` | states incl. superseded; one comment per PR; no keys | red |
| 3 | R-15 | unit | `scripts/preview/mcp-check.test.mjs` | pinned Inspector command, masked token, skipped without MCP route | red |
| 3 | R-10 | architecture | `tests/architecture/docs.test.mjs` | `docs/PREVIEWS.md` exists and is linked | red |
| Final | R-1 to R-16 | manual | PR note | one real run by the owner | — |

## 8. Observability

N/A for the app. Workflow logs and the sticky comment are the signals; a failed deploy fails the run. Logs name PR numbers only. No personal data.

## 9. Rollout and rollback

- **Rollout:** policy-driven (R-11); one-time manual setup in the runbook: create the second Free project, the `preview` environment, secrets, labels, then make `preview-gate` required after its first green run.
- **Rollback:** disable the workflows; the preview project can be paused or deleted. No production data or schema is touched.
- **Risks:** (1) the Free project pauses and the restore API path is unconfirmed (spike); (2) only one PR is live, so parallel reviews need a re-run to retake the slot; (3) a mispointed reset secret would be destructive, hence the guard; (4) if `preview-gate` is required and Supabase or the host is down, merging is blocked (`no-preview` or an admin merge unblocks).

## 10. Consequences

- **Positive:** previews at zero cost on the Free plan, one stable URL, one Google redirect if added later, most of the built code reused.
- **Negative / debt taken on:** one live preview at a time; resets are destructive; a second Free project is used up (2 allowed), leaving none for staging.

### Open questions

1. **App hosting for the preview** (blocks phase 3). Assumed Vercel deployed from Actions with a token and no Git link.
2. **Which Free project is production.** The preview project must be a separate second project. Confirm production is the first one.
3. **Google sign-in on the preview.** With one stable project and URL it can be registered once. It would let any Google account create data on a public preview. Keep email and password only, or add Google?
4. **No-preview label scope.** From ADR-0004: allowed on PRs touching app paths?
5. **MCP check token.** Password-grant token vs the OAuth server's token, decided in the spike.

## 11. Work breakdown (optional)

- [ ] Phase 1 · Scripts
- [ ] Phase 2 · Workflows
- [ ] Phase 3 · App, Auth, MCP and docs
