---
name: write-agent-record
description: Turn an idea for changing the dev agents, skills, workflow, gates, tool permissions, model pins or a runtime agent's prompts into a Draft Agent Record (AGR) in the docs/agents/records/_TEMPLATE.md format, by interviewing the user. Use when the user types /write-agent-record <idea>.
model: opus
---

# Write Agent Record

Turn an idea about the agent system into a **Draft Agent Record (AGR)**. Terms are defined in `docs/ai/GLOSSARY.md`; the process is in `docs/agents/README.md`. Use it for changes to dev agents (`.claude/agents/`), skills (`.claude/skills/`), the workflow and its gates (`docs/WORKFLOW.md`), tool permissions, model pins, and the prompts and model settings of runtime agents.

Do **not** use it, and say so and stop, when:
- the idea is a user-visible AI feature, a new runtime agent or a new LLM provider: that needs `/write-spec` or `/write-adr`, plus an AGR afterwards for prompts and model settings;
- the idea is an MCP tool: that is ADR section 4.4;
- it is a typo or wording fix: a normal pull request is enough.

Everything you write is in **English**, even if the user answers in another language. Say *dev agent* or *runtime agent*, never just "agent".

## Inputs

- The user's idea (the skill argument or the triggering message).
- The template `docs/agents/records/_TEMPLATE.md`. Read it first; it is the source of truth for sections.
- Context to check before asking anything: `CLAUDE.md`, `docs/WORKFLOW.md`, `docs/ai/GLOSSARY.md`, the agent or skill files the idea touches, existing AGRs in `docs/agents/records/` (find the ones this supersedes, and the next free number, also on open PRs: `git ls-remote --heads origin` and `gh api repos/{owner}/{repo}/pulls`).

Never ask what these sources answer. Say what you found ("`qa` already lists `Bash`; this would remove it").

## Process

### Phase 1 · Understand and restate (no questions yet)

Restate in one message: the change in 1 to 2 sentences, which files it touches, the AGR it supersedes if any, and what you will assume. Ask the user to confirm or correct.

### Phase 2 · Interview, one short round per theme (3 to 4 questions)

1. **Reason and evidence**: what went wrong or is missing today? A pull request, a missed audit finding, a gate that was unclear. No evidence means a guess; record it as one.
2. **Expected effect**: which workflow criterion should move (red test before implementation, AC coverage, small PR size, audit findings reaching step 7, gate rework), or `no behavior change`. Propose a measurable condition for vague answers.
3. **Permissions and data**: tools granted or removed, files or systems reachable, any contact with user data, secrets or production (a dev agent must not have any). For a runtime agent: budget, timeout, prompt-injection exposure, PII rules for prompts and logs. Granting new tools or reach to user data needs explicit human approval in the pull request; say so in the record.
4. **Verification and rollback**: how it is checked before merge (dry run on a past task, red tests for a runtime agent, a workflow check) and how it is undone.

Propose defaults and ask yes or no. Stop when the record is solid; if the user says "just write it", write it and list everything unconfirmed as `(assumed)`.

### Phase 3 · Write the record

1. Fill the template keeping its headings. Set `Status: Draft`, the scope (`dev-agent`, `skill`, `workflow`, `runtime-agent`, `llm-config`), the date and the next AGR number. Section 6 (Result) stays empty with the text "To be filled after the next feature run that uses this change."
2. Keep it to about one page. Link files, do not paste them.
3. Make the change itself in the same branch when it is small and the user asked for it; otherwise describe it in section 1 and leave it for a follow-up commit.

### Phase 4 · Deliver

1. Save `docs/agents/records/AGR-NNNN-<kebab-slug>.md`.
2. Branch from `main` as `chore/agr-NNNN-<slug>` (never `claude/*`), commit `📝 docs(agents): add AGR-NNNN <title>` (the change itself in its own commit, for example `♻️ refactor(agents): ...`), push and open a pull request against `main` using `.github/PULL_REQUEST_TEMPLATE.md`. Title: `📝 docs(agents): add AGR-NNNN <title>`. The repository is public: no session, thread or project ids or links, no emails or personal data.
3. Reply with the path and PR link, a 3-line summary (change, reason, expected effect), assumptions, and the next step: review, merge, and fill the Result section after the next feature run.

Never mark a record `Active`: that happens when its Result is filled and positive.
