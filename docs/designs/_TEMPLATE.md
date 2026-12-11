# DES-XXX · <Feature name> · Handoff

> **How to use:** `/write-design <SPEC-id>` produces two things for a spec with a web UI: a **prototype** in Claude Design (a canvas with one artboard per screen, full navigation and mock data, built on the Open Finance design system) and this **handoff**, the specification that agents implement. In `repo` mode the handoff lives in `docs/designs/SPEC-NNN-<slug>/handoff.md` on the spec's `feat/<feature>` branch, next to `mock-data.json` and `prototype/` (the exported artboard sources). In `linear` mode it is a Linear document attached to the issue (`docs/SPEC_SOURCES.md`). `DES-XXX` uses the spec's number.
> The handoff is self-sufficient: an agent must be able to implement every screen from it and the files beside it, without opening the prototype. It describes UI only: screens, flows, states, components, forms, copy and accessibility. Business rules come from the spec, technical decisions from the ADR. Everything follows `docs/DESIGN_SYSTEM.md` and its patterns. Mock data is fictional.
> The repository is public: never put the prototype's link, session ids or personal data here. Refer to the prototype by its title.

| Field | Value |
|---|---|
| Status | Draft · In review · Approved · Superseded |
| Spec | SPEC-XXX |
| Prototype | Claude Design canvas "DES-XXX · <Feature name>" (private; ask the owner for access) |
| Design system | `docs/DESIGN_SYSTEM.md`, theme `src/app/globals.css` |
| Last updated | YYYY-MM-DD |

---

## 1. Scope

The stories (US-n) and acceptance criteria (AC-n) with UI, and what is not designed here (MCP, emails, jobs).

## 2. Navigation map

Where the feature sits in the app shell (sidebar group and item) and every route it adds.

```mermaid
flowchart LR
  A[Screen A] --> B[Screen B]
```

## 3. Screens

One subsection per screen (one artboard in the prototype).

### 3.1 <Screen name> · `<route>`

| | |
|---|---|
| Artboards | `prototype/<File>.mobile.dc.html` (390 wide, drawn first) and `prototype/<File>.dc.html` (desktop) |
| Stories and ACs | US-n, AC-n |
| Patterns | app shell, tables, modals, ... (`docs/design-system/patterns/`) |
| Layout | mobile first: the base (phone) structure in Tailwind, then what changes at `md:` and `lg:` (columns, sidebar, dialog vs drawer, max width) |
| Components | shadcn components, in reading order |
| Data | the fields shown and their source in `mock-data.json` |
| Interactions | what each control does; links to other screens |
| States | empty, loading, error, success, others (see section 5) |
| Copy | title, button labels, messages, exactly as in the prototype |

## 4. Flows

A Mermaid `flowchart` for each main flow, and a `stateDiagram-v2` for any screen or form with more than two UI states. Every AC with UI is visible in a flow.

## 5. States

| Screen or region | Empty | Loading | Error | Success | Other |
|---|---|---|---|---|---|
| | | | | | |

## 6. Components to add

shadcn components the feature needs that are not in `src/components/ui` yet (`pnpm dlx shadcn@latest add ...`). Custom components, with the reason.

## 7. Forms

| Form | Field | Control | Required | Validation and message | Default |
|---|---|---|---|---|---|
| | | | | | |

## 8. Money, dates and copy rules

Formats, signs, empty values, date display, tone.

## 9. Accessibility

Keyboard order, focus after each action, labels, live regions, contrast notes.

## 10. Mock data

What `mock-data.json` contains and which screen uses which part. Amounts in minor units.

## 11. Assumptions and open questions

Every choice the user did not confirm, marked `(assumed)`, and every question for the spec or the ADR.

## 12. Handoff checklist

- [ ] Every screen of the prototype has a section in 3, with its artboard file.
- [ ] Every AC with UI appears in a flow (4) and in a state row (5).
- [ ] Every element maps to a shadcn component or a Tailwind layout; custom ones are justified.
- [ ] Every form has fields, validation and messages (7).
- [ ] Empty, loading and error exist for every data-driven region.
- [ ] Every screen has a mobile artboard, drawn before the desktop one, and its layout row starts from mobile.
- [ ] `mock-data.json` uses minor units and fictional data only.
- [ ] No prototype link, session id or personal data in the repository.
