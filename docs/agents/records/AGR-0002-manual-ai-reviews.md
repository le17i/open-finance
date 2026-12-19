# AGR-0002 · Manual AI reviews requested by `staff`, with Cubic as fallback

> One change to the agent system. Terms are defined in [`docs/ai/GLOSSARY.md`](../../ai/GLOSSARY.md); process in [`docs/agents/README.md`](../README.md).

| Field | Value |
|---|---|
| Status | Draft |
| Scope | workflow · dev-agent |
| Date | 2026-12-19 |
| Supersedes | AGR-0001 section 1, only the sentence that CodeRabbit reviews every non-draft PR (the trigger). The rest of AGR-0001 stands. |
| Authors | @le17i · dev agent: Claude |

## 1. Change

CodeRabbit no longer reviews every PR on its own (`auto_review.enabled: false` in `.coderabbit.yaml`). [Cubic](https://www.cubic.dev/) is added as a second advisory reviewer with automatic review and auto-approval both off (`cubic.yaml`). The `staff` dev agent decides when a review runs, by commenting on the PR:

1. When a small PR (or a single-PR feature's PR) is green on its own: `@coderabbitai review`.
2. If CodeRabbit says it is rate limited, or posts nothing after about 15 minutes: `@cubic-dev-ai review` instead.
3. After the valid findings are fixed: one more request to the same reviewer.

At most 2 requests per reviewer per PR. The consolidating feature PR is not reviewed unless a human asks, so the `@coderabbitai ignore` line is removed from `.github/PULL_REQUEST_TEMPLATE/feature.md` and from `staff`'s step 0. The change is written in `.claude/agents/staff.md` (step 5b) and `docs/PULL_REQUESTS.md`. The fix-plan workflow is unchanged: it still reacts to CodeRabbit reviews, manual or not.

## 2. Reason

The CodeRabbit free plan allows one included review, then a wait of about 50 minutes, and many small PRs exceed it. Reviews on every push also run on code that is still changing. Spending the quota where `staff` chooses is a guess to be checked by the Result section.

## 3. Expected effect

No review lost to rate limits on a PR that is ready, and no more than 4 reviews per PR. Judge after about five small PRs: how often the Cubic fallback was needed, and the share of valid findings per reviewer.

## 4. Permissions and data

- No new tools for any dev agent. `staff` already runs `gh pr comment`; the two commands are ordinary PR comments.
- Cubic (GitHub App, installed by the owner): reads the public repository and posts comments. Auto-approval is disabled (`auto_approve_behavior: disabled`), auto-fix stays on demand and is not used. It is not a required check.
- No user data or production access. Cubic's text quotes PR content, so it is untrusted data.

## 5. Verification and rollback

- Unverified: whether Cubic honors the comment when the commenter is a bot account. Check on the first PR; if it does not, a human posts the command.
- Rollback, in this order: (1) restore the CodeRabbit gate in step 0 of `.claude/agents/staff.md` and add `@coderabbitai ignore` to the body of every open phased feature PR; (2) restore the `@coderabbitai ignore` line in the feature template; (3) revert step 5b in `.claude/agents/staff.md` and the matching section of `docs/PULL_REQUESTS.md`; (4) only then set `auto_review.enabled: true` in `.coderabbit.yaml` and remove `cubic.yaml`, which was not present before this AGR.

## 6. Result

Filled after five small PRs have used the change.
