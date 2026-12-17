# Agent Records (AGR)

An **Agent Record** documents one change to the agent system: dev agents, skills, the workflow and its gates, tool permissions, model pins, and the prompts and model settings of runtime agents. Terms are defined in [`docs/ai/GLOSSARY.md`](../ai/GLOSSARY.md).

ADRs are not used for this work. They record architecture decisions for product code and need an `Accepted` gate before work starts. Agent changes are small, frequent and judged by measured behavior, so an AGR is lighter and gets a **Result** section after the change has been used.

- Create one with `/write-agent-record <idea>`.
- Files: `docs/agents/records/AGR-NNNN-<slug>.md` (sequential, 4 digits), from [`records/_TEMPLATE.md`](records/_TEMPLATE.md).
- Branch: `chore/agr-NNNN-<slug>`. Commit: `📝 docs(agents): add AGR-NNNN <title>` for the record, then the change itself, for example `♻️ refactor(agents): ...` or `✨ feat(agents): ...`.
- Review: a normal pull request review. There is no `Accepted` gate, except when the change grants an agent new tools or reach to user data, which needs explicit human approval in the PR.
- Status: `Draft` → `Active` (after the Result is filled and positive) or `Reverted`. A later AGR can mark an earlier one `Superseded by AGR-XXXX`. Do not rewrite an `Active` record; add a new one.

## Scope values

`dev-agent`, `skill`, `workflow`, `runtime-agent`, `llm-config`.

## Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Draft: AGR opened with the change
    Draft --> Active: merged, used on a feature run, Result is positive
    Draft --> Reverted: Result is negative
    Active --> Superseded: a later AGR replaces it
    Active --> Reverted: regression found
```
