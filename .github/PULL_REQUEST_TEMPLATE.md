<!--
PR title = the squash commit on main, so it must follow docs/COMMITS.md:
  <gitmoji> <type>(<scope>): <subject>     e.g. ✨ feat(accounts): add credit card statement closing
Keep every section. Write "None" instead of deleting a section that does not apply.
See docs/PULL_REQUESTS.md for guidance on each section.
-->

## Description

<!-- 1 to 3 sentences: what this PR does and why. Link the spec and ADR. -->

- Spec:
- ADR:
- Feature PR (small PRs only): #
- Small PRs (feature PR only): #

## Diagram

<!-- Optional Mermaid diagram of what changes: a flow, a sequence or a before/after. See docs/DIAGRAMS.md. Write "None" if it adds nothing.

```mermaid
flowchart LR
  A --> B
```
-->

None

## Files changed

<!-- Group by area; one line per file or folder, saying what changed. -->

| Area | Files | Change |
|---|---|---|
|  |  |  |

## Decisions made

<!-- Choices taken while implementing that a reviewer should know about: alternatives considered, deviations from the ADR (should be none), assumptions. -->

-

## Acceptance criteria

<!-- Copy each AC/BR from the ADR and point to the test that proves it. -->

- [ ] AC-1: … — `path/to/test.ts`

## Risks

<!-- What could break, data/migration impact, security or privacy impact, rollback plan. -->

-

## Checklist

- [ ] PR title and commits follow `docs/COMMITS.md` (gitmoji + type)
- [ ] Small PR: base is the feature branch (or the lower small PR), about 400 changed lines at most, one concern
- [ ] Linked ADR is `Accepted`; no deviation from it
- [ ] Test commits come before implementation commits (TDD)
- [ ] Every AC/BR has a test with its id in the test name
- [ ] `pnpm check` and `pnpm test` pass locally
- [ ] Feature README updated
- [ ] Diagrams (spec, ADR, README, PR) match the change and render on GitHub
- [ ] New user data is protected by RLS, with pgTAP tests (positive and negative)
- [ ] All external input is validated with Zod
- [ ] Money handled in integer minor units + currency code
- [ ] No secrets, tokens or real personal data in code, fixtures or logs
- [ ] `qa` coverage checklist and `auditor` verdict **pass** (link the report)
