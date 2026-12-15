# AGR-0002 · Named gates, lighter paths, stage inputs and outputs, and a permissions table

> One change to the agent system. Terms are defined in [`docs/ai/GLOSSARY.md`](../../ai/GLOSSARY.md); process in [`docs/agents/README.md`](../README.md).

| Field | Value |
|---|---|
| Status | Draft |
| Scope | workflow |
| Date | 2026-12-15 |
| Supersedes | none |
| Authors | @le17i · dev agent: Claude |

## 1. Change

Make four things explicit in `docs/WORKFLOW.md`, which today are only implied by the step table and the `staff` file:

1. **Gates**: a table that names each human decision point (`spec-approval`, `design-review`, `adr-approval`, `phase-review`, `audit-verdict`, `final-merge`) with who decides, what they review and the allowed answers.
2. **Lighter paths**: which steps are skipped for no-UI work, technical work, a dev agent change and a wording fix in a doc.
3. **Stage inputs and outputs**: what each stage consumes and produces, and where.
4. **Dev agent permissions**: one table with each dev agent's tools, what it may change and what it must not.

Documentation only. No agent file or tool list changes.

## 2. Reason

Gates and skip rules live in prose across `WORKFLOW.md` and `staff.md`, so a dev agent or a new contributor has to infer them. Evidence: `docs/WORKFLOW.md` covers only two lighter paths (design, technical ADR). A lighter path for bug fixes is deliberately left out: it needs `staff` and `auditor` changes (an entry without a spec or ADR, and an audit brief in place of ADR section 5) and is a separate AGR. The ideas come from the Open Factory Spec's blueprint gates and least-privilege workers, taken as practices, not as a format.

## 3. Expected effect

No behavior change in what is built. Expected to reduce gate rework (a human asked to revise at a gate for a reason that was not written down) and to let `staff` pick a lighter path without asking. To be judged on the next two feature runs once the scorecard exists; until then the check is qualitative.

## 4. Permissions and data

- No tools are granted or removed. The permissions table documents the current `tools` fields.
- The table's scope column is a convention enforced by review, not by tool restrictions (stated in the doc).
- No user data, secrets or production access involved.

## 5. Verification and rollback

- Every dev agent and tool list in the table matches `.claude/agents/*.md` (checked by hand in this PR; a `check:workflow` script is planned).
- The gate names and lighter paths are consistent with the step table and `docs/SPEC_SOURCES.md`.
- Rollback: revert the commit; nothing else depends on it.

## 6. Result

To be filled after the next feature run that uses this change.
