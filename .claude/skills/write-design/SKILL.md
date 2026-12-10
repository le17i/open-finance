---
name: write-design
description: Turn a Ready-for-ADR Open Finance spec that has a web UI into a design in the docs/designs/_TEMPLATE.md format (screens, flows, states, shadcn components, forms, accessibility, Mermaid flows). Use when the user types /write-design <SPEC-id or LIN-id> after the spec is written.
---

# Write design

Turn an existing spec into a UI design that the `staff` agent can reference in the ADR (section 4.5) and the `frontend` agent can implement. The output is **UI-level only**: screens, flows, states, components, forms, copy and accessibility. No tables, endpoints, libraries or business rules; those stay in the spec and the ADR.

Everything you write is in **English**, even if the user answers in another language.

**This skill is manual.** The user runs `/write-design <id>` after the spec is written and reviewed. `/write-spec` and `staff` never start it. Do not start `staff` either.

## Inputs

- The spec id: `SPEC-012` (repo spec) or a product-tool id such as `LIN-123` (matches an adapter `idPattern` in `.claude/workflow.json`). No id: ask for it.
- Read `.claude/workflow.json` (`specSource`; the user can override it for this run) and `docs/SPEC_SOURCES.md`.
- The template `docs/designs/_TEMPLATE.md` (source of truth for sections) and `docs/DESIGN_SYSTEM.md` (shadcn preset and rules).
- Context to check before asking anything: `docs/DOMAIN.md`, `docs/CONVENTIONS.md`, existing designs in `docs/designs/`, existing screens in `src/app` and `src/features/*/README.md`, and the installed components in `src/components/ui`. Reuse the navigation, terms and patterns that already exist. Never ask what these answer.

## Process

### Phase 1 · Read the spec

1. **`repo` mode:** find the branch with `git ls-remote --heads origin 'feat/<id lower case>-*'` and its open draft PR, check it out and read `docs/specs/<id>-*.md`. If no branch or PR is found, or more than one, stop and ask. **Product-tool mode:** fetch the spec (description, comments, linked documents) with the adapter; if the tool is unavailable, stop and ask.
2. If the spec status is not `Ready for ADR`, say what is missing and ask whether to continue anyway; record that in the design's open questions.
3. If the spec's §10 does not include the web app surface, say the feature has no UI and stop: no design is needed.
4. List every story and AC that has UI.

### Phase 2 · Restate and confirm

Write a short message with: the screens you expect, where they sit in the navigation, the main flows, and what you will assume. Ask the user to confirm or correct it, in one message.

### Phase 3 · Interview in rounds

Ask 3 to 5 questions per round, propose defaults, and skip what the spec already answers. Typical rounds:

- **A · Navigation and screens:** where it lives, list vs detail, dialog vs page, what is the main action of each screen, mobile behavior.
- **B · States:** empty, loading, error, success, partial and no-permission states for every data-driven part; what the user can do from each.
- **C · Forms and copy:** fields, controls, validation messages and timing, destructive-action confirmations, tone of messages.
- **D · Money, dates and accessibility:** amounts and dates display, status shown without relying on color, keyboard and focus, anything sensitive that can be hidden.

Challenge vague answers ("clean", "simple") and ask for a concrete example. If the user says "just write it", go to Phase 4 and list everything unconfirmed under open questions, marked `(assumed)`.

### Phase 4 · Write the design

1. Fill **every** section of `docs/designs/_TEMPLATE.md` in order, keeping headings and numbering. `DES-XXX` uses the spec's number. Status `Draft`, or `Approved` only if the user said so.
2. Map every element to a shadcn component with the project preset (`docs/DESIGN_SYSTEM.md`). Check `src/components/ui` for what is installed and list the ones to add. A custom component needs a reason. Never invent colors, radii or fonts; use theme tokens.
3. **Diagrams (`docs/DIAGRAMS.md`):** a `flowchart` for the navigation (section 2) and each main flow, and a `stateDiagram-v2` for the UI states of any screen or form with more than two states. Every AC with UI must be visible in a diagram path. Fictional data only.
4. Cover empty, loading and error states for every data-driven part, and accessibility for every screen.
5. Do not restate or change the spec's business rules. A conflict or gap goes to the open questions and to the user.
6. Mark anything the user did not confirm with `(assumed)`. Run the design checklist (section 11) yourself and tick only what is true.
7. Show the user the screens list, the flows and the open questions for a last confirmation.

### Phase 5 · Deliver

**`repo` mode**
1. Save to `docs/designs/<SPEC-id>-<slug>.md` on the spec's `feat/<id>-<slug>` branch (never a new branch, never `claude/*`).
2. Commit as `📝 docs(design): add DES-NNN <feature>`, push, and add a line to the draft PR body: `Design: docs/designs/<file>` (update the body, create no new PR). The repository is public: no session, thread or project ids or links, no emails or personal data.

**`linear` mode**
1. Do not create a repo file. Ask before creating anything in Linear, then create a Linear document with the design (template format) and link it to the issue (attachment plus a comment), following the adapter contract in `docs/SPEC_SOURCES.md`. Keep the title `DES-<number>: <feature>`.
2. If `staff` already opened the feature PR, add the design reference (the Linear id and document title, not a private link) to its body.

**Both modes** reply with the design's location, a 3-line summary (screens, flows, new shadcn components), the open questions and assumptions, and the next step: review the design, then `staff <id>` (it reads the design when writing ADR section 4.5).

## Updating a design

If the design changes after the ADR is `Accepted`, write the change in the design with a new `Last updated` date and tell `staff`: UI to-dos in the ADR are not edited; a decision change needs a new ADR (`docs/WORKFLOW.md`).
