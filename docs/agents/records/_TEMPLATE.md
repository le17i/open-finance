# AGR-NNNN · <Change title>

> One change to the agent system. Short on purpose: a page or less. Terms are defined in [`docs/ai/GLOSSARY.md`](../../ai/GLOSSARY.md); process in [`docs/agents/README.md`](../README.md).

| Field | Value |
|---|---|
| Status | Draft · Active · Superseded by AGR-XXXX · Reverted |
| Scope | dev-agent · skill · workflow · runtime-agent · llm-config |
| Date | YYYY-MM-DD |
| Supersedes | AGR-XXXX, or none |
| Authors | @ (human) · agent: (if any) |

## 1. Change

What changes, in one paragraph: which agent, skill, prompt, tool list, model, gate or rule, and in which files.

## 2. Reason

The observed problem, with evidence (a pull request, a missed audit finding, a scorecard number). No evidence means a guess; say so.

## 3. Expected effect

Which criteria should move and by how much, or `no behavior change`.

## 4. Permissions and data

- Tools granted or removed, and the files or systems each agent can reach.
- Does it touch user data, secrets or production? (A dev agent must not.)
- Runtime agents only: budget (tokens, calls), timeout, prompt-injection exposure, PII rules for prompts and logs.

## 5. Verification and rollback

How the change is checked before merge (a dry run on a past task, red tests for a runtime agent, a lint or workflow check) and how it is undone.

## 6. Result

Filled after the next feature run that used the change: what moved, what did not, and the decision (`Active` or `Reverted`).
