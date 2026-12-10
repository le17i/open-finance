# DES-XXX · <Feature name>

> **How to use:** `/write-design <SPEC-id>` fills this template from a spec in `Ready for ADR` that has a web UI. `.claude/workflow.json` decides where it lives (`docs/SPEC_SOURCES.md`): `docs/designs/SPEC-NNN-<slug>.md` on the spec's `feat/<feature>` branch and draft PR (`repo`), or a document attached to the Linear issue (`linear`). `DES-XXX` is the spec's number, so SPEC-012 has DES-012.
> A design is about **what the user sees and does**: screens, flows, states, components and accessibility. No tables, endpoints or business rules; those come from the spec and the ADR. Use only shadcn components with the project preset (`docs/DESIGN_SYSTEM.md`). Diagrams are Mermaid (`docs/DIAGRAMS.md`). Fictional data only.
> The `staff` agent reads this design when it writes ADR section 4.5, and the `frontend` agent implements it. The design never overrides the spec: a conflict goes to the human.

| Field | Value |
|---|---|
| Status | Draft · In review · Approved · Superseded |
| Spec | SPEC-XXX (<Linear link>) |
| Owner | @ |
| Design system | shadcn preset `b1f1zSuUrQ` |
| Last updated | YYYY-MM-DD |

---

## 1. Scope

Which stories (US-n) and acceptance criteria (AC-n) of the spec have UI, and which parts of the spec are not designed here (MCP, emails, jobs).

## 2. Navigation and routes

Where the feature lives in the app navigation, and its screens as URLs (for example `/accounts`, `/accounts/[id]`).

```mermaid
flowchart LR
  A[Screen A] --> B[Screen B]
```

## 3. Screens

One subsection per screen. Describe layout in words and, where it helps, a simple structure list (header, filters, table, side panel). Responsive behavior: what changes on mobile.

### 3.1 <Screen name>

- **Purpose and stories:** US-n, AC-n.
- **Layout:**
- **Content and actions:**
- **Mobile:**

## 4. Flows

Mermaid `flowchart` (screens and decisions) or `stateDiagram-v2` (UI states of one screen, such as a form) for each main flow. Every AC that has UI must be visible in a flow.

```mermaid
flowchart TD
  A[Start] --> B[End]
```

## 5. States

For every screen and every data-driven part, define each state. Write "n/a" with a reason instead of leaving a blank.

| Screen or part | Empty | Loading | Error | Success or done | Other (partial, offline, no permission) |
|---|---|---|---|---|---|
| | | | | | |

## 6. Components

Map every element to shadcn. Mark any custom element and justify it.

| Element | shadcn component(s) | Variant or notes |
|---|---|---|
| | | |

New shadcn components to add (`pnpm dlx shadcn@latest add ...`):

## 7. Forms

For each form: fields, label, type, required, help or error text, default, validation message and when it shows (on blur, on submit). The rules come from the spec's business rules; the same Zod schema will validate it.

| Form | Field | Control | Required | Validation and message |
|---|---|---|---|---|
| | | | | |

## 8. Money, dates and copy

- How amounts are shown (currency, sign, color only as a secondary cue), negative and zero values.
- How dates and due dates are shown and picked.
- Copy: titles, button labels, empty-state and error messages. Plain language, no internal terms.

## 9. Accessibility

- Keyboard order and focus (dialogs, menus, forms, after submit).
- Labels, errors announced to screen readers, and status that does not rely on color alone.
- Contrast in light and dark, touch target size, reduced motion.

## 10. Open questions (optional)

Decisions the design could not make alone.

## 11. Design checklist

- [ ] Every AC with UI appears in a flow (section 4) and has its states (section 5).
- [ ] Every element maps to a shadcn component (section 6); custom ones are justified.
- [ ] Every form has fields, validation and messages (section 7).
- [ ] Empty, loading and error states exist for every data-driven part.
- [ ] Accessibility section filled for each screen.
- [ ] Mobile behavior described for each screen.
- [ ] No technical or business decision that belongs in the spec or the ADR.
