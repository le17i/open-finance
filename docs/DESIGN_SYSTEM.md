# Design system · Open Finance

Every screen is built with **shadcn/ui** on Tailwind, themed by one shared preset. Designs (`docs/designs/`) and the `frontend` agent use this system and nothing else.

| | |
|---|---|
| Library | shadcn/ui, components in `src/components/ui` (`components.json`) |
| Preset | `b1f1zSuUrQ` ([preview](https://ui.shadcn.com/create?template=react-router&preset=b1f1zSuUrQ)) |
| Framework | Next.js App Router (the preview link uses the `react-router` template only to render the preset; the project is not React Router) |
| Theme | CSS variables in `src/app/globals.css`, light and dark |
| Icons | `lucide`, as configured in `components.json` |

## Rules

1. The preset is the source of truth for style, base color, theme, radius, font and icon library. Never hand-pick colors, radii or fonts in a feature; use the theme tokens (`bg-background`, `text-muted-foreground`, `border`, ...).
2. Use an existing shadcn component first. Add a new one with `pnpm dlx shadcn@latest add <component>` so it matches the preset. A custom component is allowed only when no shadcn component or composition fits, and the design must say why.
3. Every design maps each element to a shadcn component (or a composition of them). See `docs/designs/_TEMPLATE.md`.
4. Light and dark mode must both work; no hard-coded colors.
5. Money is right-aligned with `tabular-nums` and formatted only at the edge (`docs/CONVENTIONS.md`).

## Applying or changing the preset

The preset id is stored here so the setup is reproducible. Apply it to the Next.js app with the shadcn CLI, not by copying the react-router template:

```bash
pnpm dlx shadcn@latest init --preset b1f1zSuUrQ
```

Review the diff of `components.json`, `src/app/globals.css` and `src/components/ui/*` before committing: the CLI must not change `aliases`, `rsc` or the CSS entry file. Changing the preset is a design-system change: open it as its own `chore/` PR so a human reviews the visual diff.

> **Status:** the preset has not been verified against the current `components.json` (`style: base-nova`, `baseColor: zinc`). The first design or the first UI phase must run the command above in a PR of its own and record the result here.
