---
name: write-design
description: Design the UI of a Ready-for-ADR Open Finance spec in Claude Design - a prototype canvas with full navigation and mock data on the Open Finance design system - and write the handoff spec agents implement. Use when the user types /write-design <SPEC-id or LIN-id> after the spec is written.
model: opus
---

# Write design

Turn a spec with a web UI into:

1. **A prototype** in Claude Design: a Design canvas titled `DES-NNN · <Feature>`, one artboard per screen, every screen reachable (sidebar, buttons, links), working modals, sheets and forms, with fictional **mock data**, built on the Open Finance design system.
2. **A handoff**: the specification that `staff` uses for ADR section 4.5 and `frontend` implements, from `docs/designs/_TEMPLATE.md`, with `mock-data.json` and the exported artboard sources.

Everything you write is in **English**. The output is UI only: screens, flows, states, components, forms, copy and accessibility. No tables, endpoints or business rules.

**This skill is manual.** The user runs `/write-design <id>` after the spec is written. `/write-spec` and `staff` never start it, and it never starts `staff`.

## Rules that do not bend

- **shadcn/ui only, app-level patterns.** Never design unit components (button, input, select...): use shadcn as it is. Screens are built from the patterns in `docs/design-system/patterns/` (app shell, sign-in, wizard, empty state, modal, floating information, forms, tables, charts, settings). A recurring need that no pattern covers is an open question, not a new pattern made inside a feature.
- **Mobile first.** Design every screen for a 360px phone first, then the desktop. See rule 1 in `docs/DESIGN_SYSTEM.md`.
- **Theme from `src/app/globals.css`.** Colors, radius and fonts come only from there (the design system mirrors it). **Tailwind** for every layout, alignment or screen part that is not a component.
- **Start from the v0 app shell.** Read `docs/designs/v0-app-shell/handoff.md` and reuse its shell, sidebar, top bar and copy rules. A new route also adds its sidebar item there.
- **Public repository.** The prototype link, artifact ids, session ids and personal data never go into the repository, a commit or a PR. Refer to the prototype by its title.

## Inputs

- The spec id: `SPEC-012` (repo spec) or a product-tool id such as `LIN-123` (matches an adapter `idPattern` in `.claude/workflow.json`). No id: ask for it.
- `.claude/workflow.json` (`specSource`; the user can override it for this run) and `docs/SPEC_SOURCES.md`.
- `docs/DESIGN_SYSTEM.md`, every pattern in `docs/design-system/patterns/`, `docs/designs/_TEMPLATE.md`, `docs/designs/v0-app-shell/` and earlier designs in `docs/designs/`, `docs/DOMAIN.md`, `src/app/globals.css`, `src/components/ui`.
- Claude Design: the artifact tools (`list_artifacts`, `create_from_type`, `publish_files`, `read_file`, ...). Without them, stop and tell the user: this skill needs Claude Design.

## Process

### Phase 1 · Read the spec

1. **`repo` mode:** find the branch with `git ls-remote --heads origin 'feat/<id lower case>-*'` and its open draft PR, check it out and read `docs/specs/<id>-*.md`. None, or more than one: stop and ask. **Product-tool mode:** fetch the spec (description, comments, linked documents) with the adapter; tool unavailable: stop and ask.
2. Not `Ready for ADR`: say what is missing and ask whether to continue; record it in the open questions.
3. Spec §10 without the web app surface: say the feature has no UI and stop.
4. List every story and AC with UI, and the patterns each one needs.

### Phase 2 · Restate and interview

1. In one message: the screens you expect, their routes and sidebar place, the main flows, the patterns per screen, the mock data you will use, and your assumptions. Ask the user to confirm or correct.
2. Then rounds of 3 to 5 questions, proposing defaults and skipping what the spec answers: (A) navigation and screens, dialog vs page vs sheet; (B) states per region: empty, loading, error, success, partial, no permission; (C) forms and copy: fields, validation messages, confirmations; (D) money, dates and accessibility. Challenge vague answers. "Just build it": go on, and mark everything unconfirmed `(assumed)`.

### Phase 3 · Build the prototype in Claude Design

1. **Design system.** `list_artifacts` with type `Design System` and use the one titled **Open Finance**. If it is missing or out of date with `globals.css` or the patterns, tell the user and stop: it is updated from the repository first (`docs/DESIGN_SYSTEM.md`, "Claude Design").
2. **Canvas.** Create one Design canvas titled `DES-NNN · <Feature>` and follow the Design type's own instructions for files, install of the design system, and publishing. Start from the v0 canvas: copy its shared stylesheet (`of.css`) and its `Sidebar` artboard, so the shell is identical.
3. **Artboards, mobile first:** two per screen, each marked interactive: first the mobile artboard (`<Screen>.mobile`, 390 wide, sidebar as a `Sheet` behind the menu button, dialogs as drawers), then the desktop page artboard (`expand: fill`, 1440 wide). Both are wrapped in the app shell with the right sidebar item active. Name them after the screens. Group them with title notes: main flow, states, shared components.
4. **Full navigation.** Every sidebar item, button and link that leads to another screen links to its artboard. Modals, sheets, popovers, tabs, wizards and form validation work in place with component state. A screen with several states gets a tweak to switch them (as the v0 empty pages do) or one artboard per state.
5. **Mock data.** Realistic and fictional (no real names, emails or account numbers), consistent across screens (totals equal the sum of their rows), amounts formatted at the edge. Keep the same data in `mock-data.json` in minor units.
6. **Check it.** Walk the prototype from the first screen through every link and state, then check how it looks when the tools allow it. Fix what is broken before the handoff.
7. Show the user the canvas and ask for review. Changes go back to steps 3 to 6.

### Phase 4 · Write the handoff

1. Fill **every** section of `docs/designs/_TEMPLATE.md`. One section in 3 per artboard, naming its file. Map every element to shadcn or Tailwind, every state, every form field and message, the exact copy.
2. **Diagrams (`docs/DIAGRAMS.md`):** the navigation `flowchart`, a `flowchart` per main flow, and a `stateDiagram-v2` for each screen or form with more than two states. Every AC with UI appears in a diagram.
3. Mark unconfirmed choices `(assumed)`. Never restate or change the spec's business rules: a conflict is an open question. Run the handoff checklist and tick only what is true.
4. Export: write `mock-data.json` and copy the canvas's artboard files (`*.dc.html`) and `of.css` into `prototype/`. Do not copy `canvas.json` or anything under `ds/`: they hold artifact links.

### Phase 5 · Deliver

**`repo` mode**
1. Save under `docs/designs/<SPEC-id>-<slug>/` (`handoff.md`, `mock-data.json`, `prototype/`) on the spec's `feat/<id>-<slug>` branch. Never a new branch, never `claude/*`.
2. Commit as `📝 docs(design): add DES-NNN <feature>`, push, and add `Design: docs/designs/<folder>/handoff.md` to the draft PR body. No prototype link.

**`linear` mode**
1. No repository files. Ask before creating anything in Linear, then create a Linear document `DES-NNN: <feature>` with the handoff, attach `mock-data.json`, link it to the issue with a comment (adapter `attach-design`, `docs/SPEC_SOURCES.md`). The prototype link may go in Linear, which is private.
2. If `staff` already opened the feature PR, add the design reference (the Linear id and document title) to its body.

**Both modes** reply with: the prototype link (in chat only), the handoff location, a 3-line summary (screens, flows, new shadcn components), the open questions, and the next step: review the design, then `staff <id>`.

## Updating a design

Change the canvas first, then the handoff, mock data and `prototype/` in the same commit, with a new `Last updated` date. After the ADR is `Accepted`, tell `staff`: UI to-dos in the ADR are not edited, a decision change needs a new ADR (`docs/WORKFLOW.md`).
