# Pull request convention · Open Finance

Feature PRs are opened by the `staff` agent as a **draft** as soon as the ADR is accepted, and marked ready for review only after the checks and the audit pass (`docs/WORKFLOW.md`, steps 3b and 8).

Every PR uses [`.github/PULL_REQUEST_TEMPLATE.md`](../.github/PULL_REQUEST_TEMPLATE.md). GitHub fills it in automatically; agents opening PRs through the API must copy it into the body themselves. Keep the sections in this order and write "None" rather than deleting one.

## Title

The title becomes the squash commit on `main`, so it follows [`docs/COMMITS.md`](COMMITS.md) and is checked in CI:

```
✨ feat(accounts): add credit card statement closing
```

## Sections

1. **Description**: 1 to 3 sentences on what and why, plus links to the spec (Linear) and the ADR.
2. **Files changed**: a short table grouped by area (db, feature, UI, tests, docs, config). Describe the change, not the diff; a reviewer should know where to look first.
3. **Decisions made**: choices made during implementation that are not in the ADR: alternatives considered, assumptions, trade-offs. Any deviation from the ADR is a blocker: write a new ADR instead.
4. **Acceptance criteria**: every AC-n / BR-n from the ADR as a checkbox, each pointing to the test that proves it. This is the same mapping `qa` checks in step 6.
5. **Risks**: what could break, migrations and data impact, security/privacy impact, rollback plan.
6. **Checklist**: the gates from `docs/WORKFLOW.md`. Tick only what is true; explain any unticked box.

## Merge

- Squash merge only. Edit the squash message only to keep it in the commit format.
- Merge needs all CI checks green and the human approval described in `docs/WORKFLOW.md` (step 9).
