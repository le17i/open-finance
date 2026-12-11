---
name: write-spec
description: Turn a rough idea or prompt into a complete Open Finance product spec in the docs/specs/_TEMPLATE.md format, by interviewing the user section by section. Use when the user wants to write, draft or start a spec, PRD or feature definition, or types /write-spec <idea>.
model: opus
---

# Write spec

Turn an initial idea into a product spec that passes the template's `Ready for ADR` checklist. The output is **product-level only**: problem, users, behavior, acceptance criteria, rules. No tables, endpoints, libraries or other technical decisions; those belong in the ADR.

Everything you write in the spec is in **English**, even if the user answers in another language.

## Spec source

Read `.claude/workflow.json` (`specSource`, default `repo`; the user can override it for this run). Phase 4 depends on it. Full rules: `docs/SPEC_SOURCES.md`.

## Inputs

- The user's initial idea (the skill argument or the message that triggered it). It can be one line or a long brain dump.
- The template at `docs/specs/_TEMPLATE.md`. Read it first; it is the source of truth for section names and order. If it is not available, use the section list in "Template structure" below.
- Context to check before asking anything:
  - `CLAUDE.md` (product, stack, language rules).
  - Existing specs in `docs/specs/` and ADRs in `docs/adr/` (avoid duplicates, find dependencies, reuse persona and terminology).
  - Feature READMEs in `src/features/*/README.md`, if the idea extends an existing feature.
  - If a Linear connector is available (and always in `linear` mode), search for an existing Project/Issue with the same idea.

Never ask the user something these sources already answer. Say what you found instead ("I see SPEC-004 already covers bank accounts; I'll list it as a dependency").

## Process

### Phase 1 · Understand and restate (no questions yet)

1. Read the idea and the context above.
2. Write a short restatement back to the user:
   - The problem as you understand it (1–2 sentences).
   - Who you think it is for.
   - The **Area** (Dashboard · Accounts & cards · Bills · Budgets & goals · Reports · Notifications · MCP · Platform) and the **surfaces** you expect it to touch (web app, MCP, emails, Inngest jobs, agent reports).
   - What you will assume unless told otherwise.
3. Ask the user to confirm or correct the restatement before going deeper. Keep this to one message.

### Phase 2 · Interview in rounds

Ask in **rounds of 3 to 5 questions**, grouped by theme, in this order. After each round, summarize what you captured in one or two lines and move on. Skip any question already answered.

**Round A · Problem, persona, outcome** (spec §1–3)
- What happens today without this feature? What does it cost the user (time, money, missed payments, anxiety)?
- Who feels this most? Any secondary persona (e.g. a couple sharing finances)?
- How will we know it worked? Push for a measurable metric and a target with a time frame. If the user has none, propose 2 options and let them pick.

**Round B · Scope** (§4–5)
- What is the smallest version that solves the problem (the first release)?
- What is explicitly **out** of scope for now? Propose likely candidates so the user only has to confirm.
- Draft the user stories yourself from the answers (US-1, US-2…) and ask the user to approve, cut or add.

**Round C · Behavior and rules** (§6–7)
For each story, propose acceptance criteria in Given/When/Then and ask the user to confirm. Probe the money-specific rules every finance feature tends to need:
- Currency: single or multiple? Conversion?
- Rounding and precision (always minor units, no implicit rounding).
- Dates: due dates, time zones, month boundaries, credit card statement closing vs due dates.
- Recurrence (monthly, yearly, installments).
- Who can see/edit (default: only the owner).
- What counts as "paid", "overdue", "over budget", etc. Define every status word.
Number each rule BR-n.

**Round D · Edge cases and errors** (§8)
Propose a list of edge cases and ask which matter and what should happen. Always consider:
- Empty state (no data yet).
- Very large numbers, zero, negative amounts, refunds.
- Duplicates, edits after the fact, deletion of something other records depend on.
- Partial failures (email not sent, job retried).
- Leap years, 29–31 day months, DST changes.

**Round E · Surfaces** (§10)
For each surface in scope, ask the one question that defines it:
- Web app: where does it live in the navigation? Any must-have screen states?
- MCP: which goals and behaviors should an LLM be able to do (read only, or also write)? Must writes be confirmed? The `staff` agent turns the answers into MCP tools in the ADR, so be concrete.
- Emails: what triggers them, how often, can the user opt out?
- Inngest jobs: what runs on a schedule, and when (user's local time)?
- Agent reports: what questions should the report answer?
Every checked surface must end up with at least one AC.

**Round F · Privacy, dependencies, risks** (§11–13)
- What personal or financial data is read, written, exported or sent to third parties (LLM provider, Resend)?
- Retention and what happens on account deletion.
- Depends on which other features/specs? What could go wrong?
- Anything still undecided? Record it as an open question instead of guessing.

### Depth rules

- **Challenge vague answers.** "It should be easy" or "show the important bills" is not a criterion. Ask what "easy" or "important" means, with an example.
- **Propose, don't interrogate.** When you can infer a good default, propose it and ask for a yes/no. Users answer faster when correcting a draft than when writing from scratch.
- **One concept, one word.** Pick a term (e.g. "bill", not "bill/payment/expense") and use it everywhere. Add a glossary line in §7 if a term could be read two ways.
- **Stay at product level.** If the user drifts into implementation ("use a cron", "add a column"), capture the intent as behavior ("reminders are sent at 9 AM local time") and park the technical idea under §13 as a note for the ADR.
- **Stop when it's solid, not when it's long.** Usually 3 to 6 rounds. If the user says "good enough" or "just write it", go straight to Phase 3 and list everything unconfirmed under §13 Open questions.

### Phase 3 · Write the spec

1. Fill **every** section of the template in order, keeping its headings, numbering and metadata table.
   - `Status`: `Draft` (or `Ready for ADR` only if the §14 checklist fully passes).
   - `ADR`: leave the placeholder.
   - `SPEC-XXX`: next free number from `docs/specs/` (or from Linear if that is where specs live); if unknown, keep `SPEC-XXX` and say so.
   - Remove `(optional)` sections that have no content; never remove required ones.
2. Every story has at least one AC; every AC has an id (`AC-n (US-m)`); every rule has an id (`BR-n`). The QA agent will turn each into a test, so each AC must be observable and unambiguous.
3. **Diagrams (`docs/DIAGRAMS.md`).** In §9, add a Mermaid `flowchart` of the user journey or business flow, and a `stateDiagram-v2` for every status the spec defines (for example paid, overdue, over budget). Draw them from the confirmed stories, ACs and BRs, at product level (no tables, endpoints or libraries), with fictional examples only. Show them to the user for confirmation. Check that each AC is visible in a diagram path and each state transition has a rule.
4. Mark anything you inferred and the user did not explicitly confirm with `(assumed)` so reviewers see it.
5. Run the §14 checklist yourself and tick only what is truly done.

### Phase 4 · Deliver

**`repo` mode**
1. Save to `docs/specs/SPEC-XXX-<kebab-slug>.md`.
2. Create the branch `feat/spec-NNN-<slug>` from `main` (id in lower case plus a kebab-case slug, `docs/BRANCHES.md`; never `claude/*`), commit the spec as `📝 docs(spec): add SPEC-XXX <feature>`, push, and open a **draft PR** against `main`. Title: the final feature's title per `docs/COMMITS.md` (e.g. `✨ feat(workspaces): add auth and workspaces`). Body: `.github/PULL_REQUEST_TEMPLATE/feature.md` (the feature name as heading, a short description of the spec with its link and `ADR: pending`, the phases table left as "Defined by the ADR", the spec details copied from the spec (scope, stories, flow diagram, AC and BR ids, open questions) and the preview link as "Not available yet"). The repository is public: no session, thread or project ids or links, no emails or personal data. The `staff` agent continues on this same branch and PR.

**`linear` mode**
1. Do not create `docs/specs/` files or a branch. Ask before creating anything in Linear, then create the Project (or parent Issue) with the spec as its description, and set it to `Ready for ADR` if the §14 checklist passes.
2. Tell the user to start the feature with `staff <id>` (for example `staff LIN-123`); `staff` creates the branch and the PR. Do not create a branch or a PR.

Never start `staff` yourself: the user approves the spec first.

**Both modes**
- Reply with:
   - The file path and PR link (`repo`), or the Linear id and link (`linear`).
   - A 3-line summary: problem, first-release scope, number of stories / ACs / BRs.
   - Remaining open questions and assumptions, if any.
   - The next step from `docs/WORKFLOW.md`: once the status is `Ready for ADR`, the `staff` agent drafts the ADR for human approval, on the spec's branch and PR (`repo`) or after being given the Linear id (`linear`).

## Template structure (fallback if the file is missing)

Metadata table (Status, Owner, Linear, ADR, Area, Priority, Last updated), then:
(Section 9 holds the Mermaid flow and state diagrams.)
1. Problem · 2. Who it is for · 3. Goal and success metrics · 4. Scope (in / out) · 5. User stories · 6. Acceptance criteria (Given/When/Then, AC-n) · 7. Business rules (BR-n) · 8. Edge cases and errors · 9. Experience (optional) · 10. Affected surfaces · 11. Privacy, security and data · 12. Dependencies and risks · 13. Open questions · 14. `Ready for ADR` checklist.
