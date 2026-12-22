# ADR-0004 · Supabase preview environments from GitHub Actions

> Technical ADR written with `/write-adr`: no spec, no product behavior. Requirements `R-n` in section 1 take the place of AC and BR in the test plan.

| Field | Value |
|---|---|
| Status | Accepted |
| Type | technical |
| Date | 2026-12-14 |
| Spec | none (technical) |
| Design | none |
| Feature | `.github/workflows/{ci,preview,preview-cleanup}.yml`, `scripts/preview/`, `supabase/config.toml`, `docs/` |
| Depends on | ADR-0001 (accepted: Supabase Auth, hand-written SQL migrations), ADR-0002 (accepted: tool layers) |
| Authors | @le17i (human) · agent: staff |
| Approved by | @le17i, 2026-12-22 |

---

## 1. Context

Today a reviewer can only see a change by running it locally. CI already starts a local Supabase stack (`supabase start` in the `test` job of `ci.yml`) for unit, integration and pgTAP tests, but nothing runs a pull request (PR) on a hosted database with a reachable URL. Features with UI (onboarding in SPEC-002, everything after) and the pentest step of the workflow ("localhost or this project's previews") need a real preview.

Hard constraints from the project owner, which shape every option below:

- **No automatic integrations.** The repository is never connected to Supabase or to a hosting provider (no Supabase GitHub integration, no Vercel or similar auto-link).
- **GitHub Actions runs everything.** Migrations, branch creation, deploys and cleanup are workflow steps that live in this repository.
- **Keys stay local or in GitHub.** Local keys live in `.env.local` (never committed). CI and deploy secrets live in GitHub Actions secrets.
- **Sign-in is Google only** (Supabase Auth, SPEC-001). Google OAuth does not allow wildcard redirect URIs.
- The repository is **public**: forks can open PRs and workflow logs are readable by anyone.

Goals: every same-repo PR that touches the app or the database can get an isolated hosted environment (database, Auth, app URL) created by a workflow, used by reviewers and the auditor, and destroyed when the PR closes, with a bounded cost.

Requirements:

- **R-1** A preview database is created from a GitHub Actions workflow with the Supabase CLI or Management API. No Supabase GitHub integration or other repository link is configured anywhere.
- **R-2** Each PR has at most one preview environment, named from the PR number, created or updated on `opened`, `reopened`, `synchronize` and `ready_for_review`, and never shared with another PR.
- **R-3** Migrations from `supabase/migrations/` are applied to the preview database by the workflow, and `supabase/seed.sql` loads test-only data. No production data is ever copied to a preview.
- **R-4** The preview is deleted when the PR closes or merges. A scheduled sweeper deletes previews whose PR is closed or older than a time-to-live (14 days), so a missed event cannot leave a paid branch running.
- **R-5** Cost is bounded: previews are created only for same-repo PRs, only when the preview policy (R-11) says so, and the number of concurrent previews is capped (5). Hitting the cap fails the job with a clear message instead of creating the branch.
- **R-6** Secrets are read only from GitHub Actions secrets of a protected `preview` environment. The workflow never runs for fork PRs, never uses `pull_request_target`, and never prints a key (masked, and no `set -x`).
- **R-7** Auth works on a preview despite the Google redirect limit: the preview database enables only seeded email and password test users, disables sign-up, and sets `site_url` and redirect URLs to the preview app URL. Production keeps Google only.
- **R-8** The app preview is built and deployed by the same workflow with the preview's Supabase URL and keys as environment variables. The hosting target sits behind one script (`scripts/preview/deploy-app`), so changing it does not change the database flow.
- **R-9** The preview URL is posted **as a comment on the PR**. The workflow creates one sticky comment (found by a hidden marker) and edits it on every run, so the PR never collects duplicates. The comment holds the app URL, the MCP URL (R-15), the commit it was built from, and the state (creating, ready, failed, deleted); on failure it links the failed job. It never contains keys, tokens or database passwords. When the preview is deleted the comment says so and drops the URLs.
- **R-15** The preview's **MCP server is checked and demonstrated with the MCP Inspector** (`@modelcontextprotocol/inspector`, Node 22.19 or newer). After the app deploy, the workflow runs the Inspector CLI against the preview MCP URL over HTTP and requires `tools/list` to succeed; that result is part of the health check behind `preview-gate` (R-14). The PR comment gives the exact Inspector commands (web client to explore by hand, CLI to repeat the check) so a reviewer or the auditor can connect in one step. While the app has no MCP route yet, the step is skipped and the comment says so.
- **R-11** A preview policy decides which PRs get a preview, from facts the workflow can read, not from convention:
  - A PR whose base is `main` gets a preview when it changes app or database paths (`src/`, `supabase/`, `public/`, `package.json`, `pnpm-lock.yaml`, config files). This covers **feature PRs** and **improvement PRs** (`feat/`, `fix/`, `refactor/`, `chore/` that touch those paths).
  - A **small PR of a feature phase** (its base is a feature branch, not `main`) gets no preview, because the feature PR previews the integrated result.
  - Docs-only PRs (such as ADRs and specs) get no preview.
  - Labels override the policy: `preview` forces a preview, `no-preview` blocks it.
  - The policy is one pure function, `shouldPreview({ baseRef, headRepo, changedFiles, labels })`, so it is unit-tested and the workflow has no policy logic of its own. When the policy turns false for a PR that already has a preview (for example the label is removed), the preview is deleted.
- **R-12** A preview is created or updated only when the PR is **ready for review** (not a draft). A draft PR gets no new preview and no update; an existing preview is left as it is when a PR is converted back to draft.
- **R-13** A preview is deployed only **after the CI checks pass** on the PR's head commit: lint, dependency rules, typecheck, format, feature checks, architecture tests, build, unit and integration tests and database tests. A red or cancelled CI run never reaches the Supabase or hosting steps.
- **R-14** The preview is a **merge gate**. A job named `preview-gate` always reports a result on every PR: success when the policy says no preview (R-11) or when the preview deployed and its health check passed; failure when the deploy or the health check fails. The project owner sets `preview-gate` as a required status check in the branch protection or ruleset of `main`, so a PR whose preview deploy is not green cannot merge.
- **R-10** A short runbook in `docs/` explains the one-time manual setup (access token, secrets, GitHub environment, labels), cost, and how to delete a preview by hand.

## 2. Decision

We will give each eligible PR its own **Supabase preview branch** (a full, isolated Supabase environment with its own database, Auth and keys), created, migrated, seeded, configured and deleted by GitHub Actions through the Supabase CLI and Management API. The preview app runs against that branch.

1. `preview.yml` is a reusable workflow (`workflow_call`) called from `ci.yml` by a `preview` job with `needs: [check, test]` (R-13), so it starts only when every CI job is green on the same commit. `ci.yml` also listens to `ready_for_review`, `labeled` and `unlabeled`. The job first runs `shouldPreview` (R-11) and the draft check (R-12); when either says no, it skips the deploy and, if the policy turned false for a PR that has a preview, deletes it. A final `preview-gate` job (`needs: [preview]`, `if: always()`) turns the result into one required status (R-14): success when the preview was skipped by policy or deployed and passed its health check, failure otherwise. It uses the `preview` GitHub environment for secrets and a per-PR `concurrency` group, so two pushes to one PR never race.
2. A script `scripts/preview/` (Node, unit-tested) wraps the CLI: create the branch `pr-<number>` if missing (never the `--persistent` flavor), wait until it is healthy, read its API URL, keys and database URL, mask them, apply migrations with `supabase db push` against the branch database URL, run the seed, and push the preview Auth config (R-7).
3. The app deploy step builds Next.js with those variables and publishes a preview URL, then writes the sticky PR comment with the URLs (R-9), and runs the Inspector health check on the MCP route (R-15). Hosting target: see section 9 and the open question; the design assumes **Vercel deployed with its CLI from the workflow using a deploy token**, with no Git connection (assumed).
4. `preview-cleanup.yml` deletes the branch and the app deployment on `pull_request: closed`, and runs daily on a schedule to sweep orphans and expired previews (R-4).
5. Google sign-in is **not** exercised on per-PR previews. It is checked locally and on production. If a hosted Google check is needed later, a separate ADR can add one persistent `staging` branch with a single registered redirect URI.

```mermaid
flowchart LR
  PR[PR opened or updated\nbase main, app paths] --> WF[preview.yml\nGitHub Actions]
  WF -->|CLI / Management API| BR[(Supabase preview branch\npr-N)]
  WF -->|db push + seed + auth config| BR
  WF -->|build with branch URL and keys| APP[Preview app URL]
  APP --> BR
  WF -->|sticky comment| PR
  CLOSE[PR closed or daily sweep] --> CL[preview-cleanup.yml]
  CL -->|delete| BR
  CL -->|delete| APP
```

## 3. Alternatives considered

| Option | Pros | Cons | Why not |
|---|---|---|---|
| A (chosen) · Per-PR Supabase preview branch created by Actions via CLI / Management API | True isolation, own Auth and keys, schema built from our migrations, deleted with the PR, fits the "Actions only" rule | Needs a paid plan (assumed Pro) and a Supabase access token as a secret; cost grows with open PRs; branch creation without the GitHub integration relies on CLI/API behavior to verify in phase 1 | — |
| B · One shared preview project, reset for each PR | One fixed project, one fixed redirect setup, flat cost, no branching feature | PRs overwrite each other, resets are destructive and slow, only one PR can be previewed at a time, a reset script holds a powerful key | Breaks isolation, and parallel PRs are normal here |
| C · Supabase GitHub integration (automatic preview branches) | Least setup, automatic cleanup | Connects the repo to Supabase, which the project owner ruled out; migrations then run outside Actions | Violates the hard constraint |
| D · No hosted database: local stack in CI plus Playwright only, no preview URL | Free, no secrets, already works | Reviewers and the pentest cannot use a live URL; nothing to click | Does not meet the goal; kept as the fallback when previews are off |
| E · One persistent `staging` branch/project for all PRs | Real Google sign-in possible, flat cost | Same sharing problem as B, plus schema drift between PRs | Useful later as a complement, not a replacement |

## 4. Technical design

### 4.1 Data model (Drizzle + Supabase Postgres)
N/A: no tables or policies change. The preview runs the existing `supabase/migrations/` and `supabase/seed.sql` (test-only users, workspaces and sample data; no real emails). Seed users use reserved `example.test` addresses.

### 4.2 Contracts (Zod)
`scripts/preview/config.ts` reads the workflow inputs (PR number, head SHA, repository, branch ref outputs) and validates them with Zod before any CLI call. The branch name is built only from the integer PR number, never from the PR title or branch name, to rule out shell injection.

### 4.3 Backend
- **Scripts** in `scripts/preview/`, each a small pure function plus a thin CLI entry: `should-preview`, `branch-name`, `create-or-update`, `wait-healthy`, `export-env`, `apply-migrations`, `apply-auth-config`, `seed`, `delete`, `sweep`, `comment`.
- **Auth config on preview** (R-7): `site_url` and `additional_redirect_urls` set to the preview URL and `/auth/callback`; email and password enabled; sign-up disabled; Google off. Applied per branch with `supabase config push` from a preview-only config file (`supabase/config.preview.toml`, assumed to be supported by the CLI; fallback is the Management API auth config endpoint). Test users are created by the seed through the Auth admin API using a password from a secret.
- **Application code** does not change. The app already reads `NEXT_PUBLIC_SUPABASE_URL`, the publishable key and server secrets from env (`src/server/env.ts`); previews set them at build time. The email and password sign-in is a config toggle in Supabase only, so no app code path differs between preview and production except which provider the sign-in page offers (see 9, risk of divergence).
- **Tool layers:** these are CI scripts, not app code, so `src/lib/*` rules do not apply. They live outside `src/`, are excluded from the app bundle and are covered by the existing lint and format checks.

### 4.4 MCP
No MCP tool changes. How the preview MCP server is reached and checked (R-15):

- **MCP URL:** the app's MCP route on the preview app URL (route path as defined by the MCP feature, assumed `/api/mcp`).
- **Automated check (CLI):** `npx @modelcontextprotocol/inspector --cli <preview-url>/api/mcp --transport http --method tools/list` with a bearer token for a seeded test user. The workflow obtains that token from the preview branch's Auth API with the test user's password (a secret), masks it, and never prints it. Whether a password-grant token is accepted by the MCP route, or the check must use the OAuth server's token, is settled in the phase 3 spike (assumed to work). Exact flag names for headers are confirmed against the Inspector's CLI reference then.
- **Manual check (web client):** `npx @modelcontextprotocol/inspector --server-url <preview-url>/api/mcp --transport http` opens the graphical client, which can run the OAuth sign-in against the preview branch's OAuth server (`auth.oauth_server` is configured on the branch with the preview URL). The PR comment prints this command.
- **Scope:** read-only `tools/list` in CI. Tool calls against previews are left to the auditor's pentest scenarios (P-4), since they depend on the tools that exist.
- **Inspector hygiene:** the Inspector stores OAuth tokens in the OS keychain or, on a machine without one, in an unencrypted file; the runbook says to use it on a personal machine, not on shared hosts, and to delete the saved connection after the PR closes. In CI it runs in a throwaway runner.
- **Pinned version:** the workflow pins the Inspector package version (no `latest`) and the runbook records the version used.

### 4.5 Frontend
N/A: no UI changes. The sign-in page shows a test-user form only when `NEXT_PUBLIC_PREVIEW=true` (assumed; to be settled with the authentication feature owner in phase 3, otherwise the auditor signs in through the Supabase Auth API).

### 4.6 Diagrams

**Main flow:**

```mermaid
sequenceDiagram
  participant D as Developer
  participant GH as GitHub PR
  participant WF as preview.yml
  participant SB as Supabase (Management API)
  participant H as App host
  D->>GH: push (base main, app paths), PR ready for review
  GH->>GH: CI jobs run (lint, types, tests, build)
  GH->>WF: CI green, call preview.yml (same repo)
  WF->>WF: shouldPreview policy and draft check (R-11, R-12)
  WF->>SB: create or get branch pr-N
  WF->>SB: wait healthy, read URL, keys, db url
  WF->>SB: db push, seed, auth config
  WF->>H: deploy with branch env vars
  WF->>H: health check
  WF->>GH: sticky comment, preview-gate status
  D->>GH: merge or close
  GH->>WF: closed
  WF->>SB: delete branch pr-N
  WF->>H: delete deployment
```

**Preview state per PR:**

```mermaid
stateDiagram-v2
  [*] --> Creating: ready for review, CI green, policy allows
  Creating --> Ready: branch healthy, migrated, deployed (preview-gate green)
  Creating --> Failed: deploy or health check fails (preview-gate red)
  Failed --> Creating: new push
  Ready --> Creating: new push (update)
  Ready --> Deleted: PR closed
  Failed --> Deleted: PR closed
  Ready --> Deleted: sweeper (closed PR or older than 14 days)
  Deleted --> [*]
```

## 5. Security and audit plan

This ADR changes CI, secrets and a publicly reachable environment. The plan is mandatory.

### 5.1 Threat model (STRIDE)

| ID | Threat | Vector | Mitigation | Test that proves it |
|---|---|---|---|---|
| T-1 | Elevation / secret exfiltration | a fork PR or a PR from a branch edits the workflow to print `SUPABASE_ACCESS_TOKEN` | workflow runs only for same-repo PRs, uses the protected `preview` environment (deployment branch policy limited to same-repo branches), no `pull_request_target`, token scoped to this one project's organization, keys masked | architecture test over `.github/workflows/preview*.yml` |
| T-2 | Denial of wallet / bypass of the gate | many PRs or label spam create many paid branches | `shouldPreview` policy (no preview for phase PRs or docs-only), cap of 5, TTL sweeper, one branch per PR number, drafts and red CI never deploy | unit test of the cap and sweep logic |
| T-3 | Information disclosure | preview holds real data or shares production keys | branch starts empty, seed is test data, no production URL, key or `service_role` of production is ever given to the preview | script test: only branch-scoped values are exported; review of workflow env |
| T-4 | Spoofing / account takeover | public preview URL with password sign-in and weak test password | sign-up disabled, only seeded users, password from a secret, previews deleted on close, pentest on previews only | pentest scenarios P-1, P-2 |
| T-5 | Tampering / injection | PR title or branch name used in a shell command | branch name derived from the integer PR number only, inputs validated with Zod, no `${{ github.event.* }}` interpolated into `run:` | architecture test greps for forbidden interpolation |
| T-6 | Repudiation | nobody knows who created or deleted a preview | every action is a workflow run with the PR and actor in the job log; sticky comment shows state | manual check in runbook |

### 5.2 Data and privacy
- No personal or financial data is added. Seed users use `example.test` addresses and fake amounts.
- Data sent to third parties: the build environment variables go to the app host. They hold the preview branch URL and publishable key, plus server secrets that exist only for that branch.
- New secrets (GitHub Actions, `preview` environment): `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF` (parent project), `PREVIEW_TEST_USER_PASSWORD`, and the app host token and project identifiers (`VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` if Vercel is confirmed). None is committed, and none goes into `.env.local` templates beyond a documented placeholder name.

### 5.3 Review focus
- R-1 · no workflow step or config references a Supabase or host Git integration.
- R-6 · event triggers, `permissions:` (least privilege, `pull-requests: write` only for the comment step), environment usage and `if:` guards for fork PRs.
- T-5 · every value reaching a shell comes through an `env:` variable or a validated script argument.
- Cleanup idempotence: deleting a missing branch is a success.

### 5.4 Security review checklist (static)
- S-1 · `preview*.yml` has no `pull_request_target`, no `workflow_run` from forks, and no `secrets: inherit`.
- S-2 · `permissions:` is set at workflow and job level and is read-only by default.
- S-3 · no step echoes env, uses `set -x`, or uploads files that may contain keys as artifacts.
- S-4 · third-party actions are pinned to a full commit SHA.
- S-5 · the seed contains no real email, name or amount.

### 5.5 Pentest scenarios (dynamic)
Run only against a preview, never production.

| ID | Surface | Attack | Expected result |
|---|---|---|---|
| P-1 | Preview Auth `/auth/v1/signup` | create a new account | rejected (sign-up disabled) |
| P-2 | PostgREST `/rest/v1/<table>` | publishable key and user B's JWT select user A's rows | empty result (RLS) |
| P-3 | Workflow | fork PR that edits `preview.yml` | job does not run and no secret is available |
| P-4 | MCP route on the preview | Inspector without a token, then with a read-only token calling a write tool | rejected before any tool runs; write tool rejected |

## 6. Implementation plan

### Delivery

- **Mode:** feature PR + small PRs (the draft PR holding this ADR is the feature PR)
- **Feature branch:** `chore/adr-0004-supabase-preview-environments`

| Small PR | Phase | Scope | Depends on | Estimated size |
|---|---|---|---|---|
| `chore/adr-0004-supabase-preview-environments-p1-scripts` | 1 | `scripts/preview/` branch name, config, cap, sweep logic and tests | none | ~300 lines |
| `chore/adr-0004-supabase-preview-environments-p2-workflows` | 2 | `preview.yml`, `preview-cleanup.yml`, architecture tests for the workflows | p1 | ~300 lines |
| `chore/adr-0004-supabase-preview-environments-p3-app-and-docs` | 3 | app deploy script, sticky comment, preview auth config, runbook | p2 | ~300 lines |

### Phase 1 · Preview scripts
Goal: pure, tested logic with the CLI behind a thin wrapper. Covers: R-2, R-3, R-4, R-5, R-11.

- [x] `qa` · red tests for R-2, R-4, R-5, R-11 (see section 7)
- [ ] `staff` · spike on a throwaway branch of a non-production project, run by the project owner: confirm `supabase branches create/get/delete` and `config push` work with an access token and no Git integration; record the exact commands and any fallback to the Management API in this ADR's notes (no real project is touched by the agent)
- [ ] `backend` · `scripts/preview/` modules (pure logic done; Zod-validated workflow input lands with the workflows in phase 2)
- [ ] `staff` · small PR opened, reviewed and merged into the feature PR

### Phase 2 · Workflows
Goal: after CI is green and the PR is ready for review, create or update the preview when the policy allows, report the `preview-gate` status, delete on close or when the policy turns false, daily sweep. Covers: R-1, R-4, R-5, R-6, R-11, R-12, R-13, R-14.

- [ ] `qa` · red architecture tests that parse the workflows (triggers, permissions, pinned actions, no interpolation)
- [ ] `backend` · `preview.yml` (reusable), the `preview` and `preview-gate` jobs in `ci.yml` (`needs: [check, test]`, explicit secrets instead of `secrets: inherit`), and `preview-cleanup.yml`
- [ ] `staff` · small PR opened, reviewed and merged

### Phase 3 · App deploy, auth config and docs
Goal: a reviewer opens a URL and signs in with a seeded user. Covers: R-3, R-7, R-8, R-9, R-10, R-15.

- [ ] `qa` · red tests for the auth config builder and the comment renderer
- [ ] `backend` · `supabase/config.preview.toml`, seed, `apply-auth-config`, `deploy-app`, `comment`
- [ ] `backend` · `scripts/preview/mcp-check` (Inspector CLI, pinned version, token from the preview Auth API, masked) and the PR comment with app URL, MCP URL and Inspector commands
- [ ] `staff` · runbook `docs/PREVIEWS.md` (manual setup, cost, manual delete), link from `docs/WORKFLOW.md` and `README.md`
- [ ] `staff` · small PR opened, reviewed and merged

### Final phase · Verification
- [ ] `staff` · every to-do above checked; section 4.6 diagrams match the workflows
- [ ] `staff` · `pnpm check`, `pnpm test`, `pnpm test:architecture` green; a real create-update-close run (and one phase PR that gets no preview) done by the project owner and noted in the PR
- [ ] `auditor` · review, security and pentest against section 5: zero open Blocking/Critical/High
- [ ] `staff` · feature PR body completed and marked ready for review

## 7. Test plan (TDD)

| Phase | R | Level | Test file | Scenario | Status |
|---|---|---|---|---|---|
| 1 | R-2 | unit | `scripts/preview/branch-name.test.mjs` | name is `pr-<int>` and rejects non-integers or injected strings | green |
| 1 | R-3 | unit | `scripts/preview/seed.test.mjs` | seed has only `example.test` addresses | green |
| 1 | R-4 | unit | `scripts/preview/sweep.test.mjs` | closed-PR and older-than-14-days branches selected, open ones kept | green |
| 1 | R-11 | unit | `scripts/preview/should-preview.test.mjs` | base `main` with app paths yes; base feature branch no; docs-only no; `preview` forces, `no-preview` blocks; fork no | green |
| 1 | R-5 | unit | `scripts/preview/cap.test.mjs` | sixth concurrent preview is refused with a clear error | green |
| 2 | R-1 | architecture | `tests/architecture/preview-workflows.test.mjs` | no Git integration config, only CLI/API steps | red |
| 2 | R-6 | architecture | `tests/architecture/preview-workflows.test.mjs` | no `pull_request_target`, fork guard, `permissions`, pinned actions, no event interpolation in `run:` | red |
| 2 | R-12 | unit | `scripts/preview/should-preview.test.mjs` | draft PR: no create or update; ready PR: allowed | green |
| 2 | R-13 | architecture | `tests/architecture/preview-workflows.test.mjs` | the `preview` job `needs` every other CI job (`check`, `test`) and has no trigger of its own that skips them | red |
| 2 | R-14 | architecture | `tests/architecture/preview-workflows.test.mjs` | `preview-gate` has `if: always()`, depends on `preview`, fails when `preview` failed or was cancelled, succeeds when skipped by policy | red |
| 2 | R-14 | unit | `scripts/preview/gate.test.mjs` | gate result table: skipped by policy, deployed and healthy, deploy failed, health check failed | red |
| 2 | R-4 | architecture | `tests/architecture/preview-workflows.test.mjs` | cleanup runs on `closed` and on schedule | red |
| 3 | R-7 | unit | `scripts/preview/auth-config.test.mjs` | email on, sign-up off, Google off, URLs from the preview URL | red |
| 3 | R-8 | unit | `scripts/preview/deploy-app.test.mjs` | env vars passed are branch-scoped only | red |
| 3 | R-9 | unit | `scripts/preview/comment.test.mjs` | comment has app URL, MCP URL, commit and state; created once, then edited (marker found); no keys or tokens in output; deleted state drops URLs | red |
| 3 | R-15 | unit | `scripts/preview/mcp-check.test.mjs` | builds the Inspector CLI command with a pinned version; masks the token; skipped with a message when no MCP route exists; fails on non-zero exit | red |
| 3 | R-15 | unit | `scripts/preview/comment.test.mjs` | comment prints the Inspector web and CLI commands for the preview MCP URL | red |
| 3 | R-10 | architecture | `tests/architecture/docs.test.mjs` | `docs/PREVIEWS.md` exists and is linked | red |
| Final | R-1..R-9, R-11 | manual | PR note | one real run by the project owner | — |

## 8. Observability

N/A for the app: no runtime code changes. For the workflows: job logs and the sticky comment are the signals; a failed create or delete fails the workflow run, which already notifies the PR. The sweeper prints the ids (PR numbers and branch names) it deletes. No personal data is logged.

## 9. Rollout and rollback

- **Rollout:** previews follow the policy in R-11, so merging the workflows only affects PRs opened or updated afterwards. One-time manual setup by the project owner (runbook): create the access token, add the secrets to a `preview` GitHub environment, confirm the Supabase plan allows branching, create the `preview` and `no-preview` labels, and add `preview-gate` as a required status check in the branch protection or ruleset of `main` (a manual repository setting, not an integration). Until that is done the gate reports but does not block merging.
- **Rollback:** disable or delete the two preview workflows, run the sweeper by hand, and delete any leftover branches in the Supabase dashboard. No application data or schema is touched.
- **Risks:** (0) the required `preview-gate` check can block merging if the preview infrastructure is down (Supabase or hosting outage); the owner can then merge as an admin or temporarily remove the required check, and `no-preview` on the PR turns the gate green by policy; (1) the CLI/API path without the Git integration is not fully confirmed, so phase 1 starts with a spike and the Management API is the fallback; (2) preview Auth differs from production (email and password vs Google), so a Google-only bug will not show on previews; (3) branching cost is usage based and not covered by the Supabase spend cap.

## 10. Consequences

- **Positive:** reviewers and the auditor get a live, isolated URL per PR; migrations are exercised on a hosted database before merge; no service is linked to the repository; cleanup is automatic and swept.
- **Negative / debt taken on:** an extra paid usage line (about $0.01344 per hour for a default-size branch, roughly $0.32 per day or $9.70 per 30 days if one stays up; assumed Pro plan, to confirm before setup); a Supabase access token with organization reach lives in GitHub secrets; Google sign-in is not covered on previews; the app host target is still to be confirmed.

### Open questions

1. **App hosting target for the preview.** Assumed Vercel deployed from Actions with a token and no Git link. Alternatives that also fit the constraints: a container on a cloud runner, or no app preview at all (database only). Needs the project owner's answer before phase 3.
2. **Supabase plan.** Branching needs a paid plan (assumed Pro). Confirm the organization has it.
3. **Seed users on previews.** Is email and password on previews acceptable, given production is Google only? The alternative is previews without sign-in (database and API only).
4. **Gate bypass.** `no-preview` makes the gate green, so anyone who can label a PR can skip the preview. Should `no-preview` be allowed only on non-app-path PRs, or is trusting labelers fine for a solo-owner repo? Also: the PR waits for the full CI before the preview starts, so the preview adds its build time to the merge path.
5. **MCP check token.** The CI check needs a token the MCP route accepts. Is a Supabase password-grant token acceptable for previews, or must CI use the OAuth server's flow (harder to automate)? Decided in the phase 3 spike.
6. **Policy details.** The policy in R-11 (base `main` plus app paths; labels override) is from the project owner's rules. Confirm the path list and that `chore/` PRs touching those paths count as improvements.

## 11. Work breakdown (optional)

- [ ] Phase 1 · Preview scripts
- [ ] Phase 2 · Workflows
- [ ] Phase 3 · App deploy, auth config and docs
