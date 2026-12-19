# AGR-0001 · CodeRabbit as advisory reviewer, triaged by `staff`

> One change to the agent system. Terms are defined in [`docs/ai/GLOSSARY.md`](../../ai/GLOSSARY.md); process in [`docs/agents/README.md`](../README.md).

| Field | Value |
|---|---|
| Status | Draft |
| Scope | workflow · dev-agent |
| Date | 2026-12-15 |
| Supersedes | none (the trigger in section 1 is changed by [AGR-0002](AGR-0002-manual-ai-reviews.md): reviews are now requested manually) |
| Authors | @le17i · dev agent: Claude |

## 1. Change

Add [CodeRabbit](https://www.coderabbit.ai/) as an independent, advisory reviewer on every non-draft PR, whatever its base branch (`.coderabbit.yaml`). When CodeRabbit submits a review, `.github/workflows/coderabbit-fix-plan.yml` runs the `staff` dev agent (`claude --agent staff`) in a read-and-comment-only mode. It posts one **fix plan** as a PR comment: each finding classified as valid, not valid or style, and for each valid one the red test `qa` writes first, then the owner and files.

Reviews happen in the small (phase) PRs. The feature PR only consolidates them and opts out with `@coderabbitai ignore` in its template body. A single-PR feature uses the default template without that line and is reviewed. `staff` checks the line when it sets the body (`.claude/agents/staff.md`, Phase B step 0).

The plan is not carried out by the workflow. A human, or a `staff` session, runs it through the normal TDD path and the small-PR rules in `docs/PULL_REQUESTS.md`.

## 2. Reason

Many small PRs wait for one human reviewer. The `auditor` reviews before the PR opens, but it is the same model family as the authors, so a second, independent reviewer is wanted. Evidence is the open PR queue (#23, #30, #31 and others), not a measured miss. This is a guess to be checked by the Result section.

## 3. Expected effect

Fewer defects reach human review, and review time per small PR drops. Target to judge after about two weeks or five small PRs: at least half of the findings accepted as valid, and no PR needing more than two plan rounds.

## 4. Permissions and data

- CodeRabbit (GitHub App): reads the public repository and posts comments. Its auto-fix, unit-test and simplify features are off, so it never commits. It is not a required check.
- The workflow's `staff` run: `Read`, `Grep`, `Glob`, `Agent`, and `gh pr view`, `gh pr diff`, `gh pr comment`. `Edit`, `Write`, `git commit` and `git push` are denied. Token scope: `contents: read`, `pull-requests: write`.
- Secret: `ANTHROPIC_API_KEY` as a repository Actions secret. No user data, no production access.
- Prompt-injection exposure: CodeRabbit's comments quote PR content, so they are untrusted. The workflow passes them through a file filtered to `coderabbitai[bot]`, tells the dev agent to treat them as data, and gives it no way to write code. It runs only for PRs from this repository, never from forks, and at most 2 plans per PR, one run at a time per PR.
- `allowed_bots: coderabbitai` lets the bot trigger the action; the job condition pins the exact login.

## 5. Verification and rollback

- The workflow is untested until the Claude GitHub App and the secret exist. First check: install both, open a small PR, confirm CodeRabbit reviews it and one plan comment appears; ask `@coderabbitai configuration` to see the applied settings.
- Rollback: delete `.github/workflows/coderabbit-fix-plan.yml` (stops the plan) and `.coderabbit.yaml` or uninstall the CodeRabbit app (stops the review). Nothing else depends on them.

## 6. Result

Filled after the next feature run that used the change.
