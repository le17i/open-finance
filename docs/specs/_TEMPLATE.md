# SPEC-XXX · <Feature name>

> **How to use:** `.claude/workflow.json` decides (`docs/SPEC_SOURCES.md`): copy this template into `docs/specs/SPEC-XXX-<slug>.md` on `feat/<feature>` (with a draft PR), or into the description of a Linear Project (or parent Issue).
> A spec is about **product**: problem, user, expected behavior and acceptance criteria. No tables, endpoints or libraries here. Use Mermaid diagrams for flows and statuses (`docs/DIAGRAMS.md`). Technical decisions go in the ADR derived from this spec.
> Sections marked `(optional)` can be removed. Everything else is required before the spec moves to `Ready for ADR`.

| Field | Value |
|---|---|
| Status | Draft · In review · Ready for ADR · In progress · Shipped · Discarded |
| Owner | @ |
| Linear | <Project/Issue link> |
| ADR | <filled in once the ADR exists: `docs/adr/NNNN-<slug>.md`> |
| Area | Dashboard · Accounts & cards · Bills · Budgets & goals · Reports · Notifications · MCP · Platform |
| Priority | P0 · P1 · P2 |
| Last updated | YYYY-MM-DD |

---

## 1. Problem

What user pain are we solving? 2 to 4 sentences, without naming the solution.

## 2. Who it is for

- **Primary persona:** e.g. a person managing their own finances across 2+ bank accounts.
- **Context of use:** when and where they feel the pain.

## 3. Goal and success metrics

| Goal | Metric | Target |
|---|---|---|
| e.g. Reduce late bill payments | % of bills paid after the due date | < 5% within 60 days |

## 4. Scope

### In scope
- 

### Out of scope
- 

## 5. User stories

One story per row. Each becomes at most one child Issue in Linear.

| ID | As a… | I want… | So that… |
|---|---|---|---|
| US-1 | user | | |

## 6. Acceptance criteria

Write them as Given/When/Then. **Each criterion becomes at least one test** (the QA agent uses this section to write the tests before implementation).

```gherkin
# AC-1 (US-1)
Given <context>
When <action>
Then <observable outcome>
```

```gherkin
# AC-2 (US-1)
Given
When
Then
```

## 7. Business rules

Rules that hold regardless of the screen. Number them so the ADR and tests can reference them.

- **BR-1:** e.g. monetary amounts are always in the account's currency, with no implicit rounding.
- **BR-2:**

## 8. Edge cases and errors

| Situation | Expected behavior |
|---|---|
| e.g. user has no accounts yet | empty state with a CTA to add one |

## 9. Experience (optional)

Figma links, wireframes, or a description of the states: empty, loading, error, success. For a feature with UI the detailed design is written afterwards with `/write-design <id>` (`docs/designs/`); keep this section at product level.

### Flow diagram

Draw the user journey or business flow in Mermaid (`flowchart`), and the lifecycle of every status this spec defines (`stateDiagram-v2`). Product level only: steps and outcomes, no tables or endpoints. See `docs/DIAGRAMS.md`. Remove if it adds nothing.

```mermaid
flowchart TD
  A([User opens the screen]) --> B{Has data?}
  B -- no --> C[Empty state with CTA]
  B -- yes --> D[Show list]
```

## 10. Affected surfaces

Check where the feature shows up. Each checked surface needs its own acceptance criteria.

- [ ] Web app (dashboard / screens)
- [ ] MCP server (tools for LLMs)
- [ ] Emails (Resend)
- [ ] Scheduled jobs / events (Inngest)
- [ ] Agent-generated reports

## 11. Privacy, security and data

- What financial or personal data does the feature read or write?
- Who can see/change it? (default: only the user themselves)
- Is there export, sharing or sending to third parties (LLM, email)?
- Retention / deletion.

## 12. Dependencies and risks

- **Depends on:** SPEC-…
- **Risks:**

## 13. Open questions

- [ ] 

## 14. `Ready for ADR` checklist

- [ ] Problem, persona and metric defined
- [ ] Every story has at least one acceptance criterion
- [ ] Edge cases listed
- [ ] Flow diagram added where it helps (and a state diagram for every status defined)
- [ ] Privacy section filled in
- [ ] No blocking open questions
