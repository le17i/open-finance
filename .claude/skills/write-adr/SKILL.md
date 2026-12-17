---
name: write-adr
description: Turn a technical idea (refactor, tooling, logger, infrastructure, dependency or pattern change) into a Draft Open Finance ADR in the docs/adr/_TEMPLATE.md format, by interviewing the user. Use for technical work with no product spec, or when the user types /write-adr <idea>.
model: opus
---

# Write ADR

Turn a technical idea into a **Draft ADR** that `staff` can implement once a human approves it. Use it for work with no product behavior: refactors, tool layers, the logger, CI and lint rules, dependency upgrades, performance or security hardening, architecture changes. For anything a user sees or does, use `/write-spec` instead. If the idea changes product behavior, say so and stop. If it is only a change to dev agents, skills, gates, tool permissions, model pins or the workflow, say so and stop: that is an Agent Record (`docs/agents/README.md`), not an ADR.

Everything you write is in **English**, even if the user answers in another language. There is no spec: the ADR itself carries the problem, the goals and the requirements.

## Inputs

- The user's idea (the skill argument or the triggering message).
- The template `docs/adr/_TEMPLATE.md`. Read it first; it is the source of truth for sections. Technical ADRs set `Type: technical`.
- Context to check before asking anything: `CLAUDE.md`, `docs/ARCHITECTURE.md`, `docs/CONVENTIONS.md`, `docs/DOMAIN.md`, existing ADRs in `docs/adr/` (find the ones this supersedes or depends on, and the next free number, also on open PRs: `git ls-remote --heads origin` and `gh api repos/{owner}/{repo}/pulls`), and the code the idea touches.

Never ask what these sources answer. Say what you found ("ADR-0003 already defines the logger; this would supersede it").

## Process

### Phase 1 · Understand and restate (no questions yet)

Restate in one message: the problem (1 to 2 sentences), why it matters now, the parts of the codebase it touches, the ADR it relates to or supersedes, and what you will assume. Ask the user to confirm or correct.

### Phase 2 · Interview in rounds

Rounds of 3 to 5 questions, grouped by theme, skipping what is already answered. After each round summarize what you captured in one or two lines.

**Round A · Problem and goals** (ADR §1)
- What hurts today (bugs, cost, risk, slow feedback, inconsistent code)? Give an example in the code.
- What is the desired end state? How will we know it worked (a measurable check: a lint rule that fires, a benchmark, a deleted dependency, all call sites migrated)?
- Draft the **requirements** yourself (`R-1`, `R-2`, ...), each observable and testable, and ask the user to approve, cut or add. They replace a spec's AC and BR ids.

**Round B · Scope** 
- Smallest version that solves it. What is explicitly out of scope?
- What is affected: features, `src/lib`, `src/server`, config, CI, docs, agents.
- Behavior that must not change (public APIs, data, URLs, MCP tools, event names). If something observable must change, it needs a migration plan.

**Round C · Options and decision** (§2–3)
Propose two or three realistic options with pros, cons and a recommendation, and let the user choose. Follow `docs/ARCHITECTURE.md` and `docs/CONVENTIONS.md` (SOLID, clean code, JS patterns where they remove a real problem). Flag any rule you would have to change; changing a rule means changing its doc and its lint config in the same PR.

**Round D · Design, risk and migration** (§4, §5, §9)
- Technical design: modules, public functions, data and config changes. Ask only what is not inferable.
- Does it touch auth, RLS, secrets, personal or financial data, logs or telemetry? If yes the audit plan (§5) is mandatory; if no, say so in §5 in one line.
- Migration order and rollback: can it ship in small steps, is there a window where old and new coexist, how is it undone?

**Round E · Tests and observability** (§7–8)
- How is each requirement proven (unit, integration, architecture test, pgTAP, e2e)? A refactor needs characterization tests before the change.
- What signals prove it works in production, if any (logs, spans, metrics)? Mark `N/A` with a reason when there is none.

### Depth rules
- **Challenge vague answers** ("cleaner", "faster"): ask for the measurable condition.
- **Propose, don't interrogate.** Offer a default and ask for yes/no.
- **Stay technical but minimal.** No speculative abstractions, no scope beyond the requirements.
- **Stop when it is solid.** Usually 2 to 4 rounds. If the user says "just write it", write it and list everything unconfirmed under open questions.

### Phase 3 · Write the ADR

1. Fill the template, keeping its headings and numbering. Set `Status: Draft`, `Type: technical`, `Spec: none (technical)`, `Design: none`, the date, the next ADR number, and `Supersedes`/`Depends on` when they apply.
2. Context (§1) holds the problem, goals and the numbered requirements `R-n`. Sections that do not apply (4.4 MCP, 4.5 frontend, product metrics) stay with `N/A` and a one-line reason; never delete sections silently.
3. Write the implementation plan (§6) as ordered vertical phases with to-dos assigned to `qa`, `backend`, `frontend`, `mcp`, `observability` or `staff`, and the Delivery table of small PRs (about 400 changed lines each).
4. Write the test plan (§7) mapping **every** `R-n` to at least one test, grouped by phase.
5. Add Mermaid diagrams where they help (`docs/DIAGRAMS.md`): module/flow `flowchart`, `sequenceDiagram` for call flows, before and after for a refactor.
6. Mark anything inferred and not confirmed with `(assumed)`. Run the template's checklist and tick only what is true.

### Phase 4 · Deliver

1. Save `docs/adr/NNNN-<kebab-slug>.md`.
2. Create the branch from `main`: `<type>/adr-NNNN-<slug>` where `<type>` is `chore`, `refactor`, `fix` or `feat` per `docs/BRANCHES.md` (never `claude/*`). Commit as `📝 docs(adr): add NNNN <title>`, push, and open a **draft PR** against `main`. Title: the title the finished work will have per `docs/COMMITS.md` (for example `♻️ refactor(logger): move logging behind the observability layer`). Body: `.github/PULL_REQUEST_TEMPLATE.md` with the ADR link and the requirements as unchecked boxes. The repository is public: no session, thread or project ids or links, no emails or personal data.
3. Reply with the ADR path and PR link, a 3-line summary (problem, chosen option, number of requirements and phases), open questions and assumptions, and the next step.

**Never start `staff` yourself, and never set the status to `Accepted`.** A human reviews the Draft ADR and sets `Accepted`; only then does the user run `staff ADR-NNNN`.
