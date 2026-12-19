# Design system · Open Finance

Open Finance's design system works at the **app level**. Unit components (button, input, select, dialog, ...) are shadcn/ui and are not redesigned here. What this system defines is how screens and flows are put together: the app shell and a small set of **patterns** that every feature reuses.

| | |
|---|---|
| Components | shadcn/ui, installed in `src/components/ui` (`components.json`), added with `pnpm dlx shadcn@latest add <component>` |
| Theme | the CSS variables in [`src/app/globals.css`](../src/app/globals.css), light and dark (shadcn preset `b1f1zSuUrQ`). This file is the only source of colors and radius |
| Fonts | Inter (`--font-sans`, body), Roboto (`--font-heading`, headings and amounts), Geist Mono (`--font-mono`), loaded in `src/app/layout.tsx` |
| Layout | Tailwind utilities (flex, grid, gap, spacing, breakpoints) for everything that is not a component |
| Icons | lucide |
| Patterns | [`docs/design-system/patterns/`](design-system/patterns/) |

## Rules

1. **Mobile first.** Every screen is designed and built for a 360px phone first, then enhanced for larger screens. Base Tailwind classes are the mobile layout; `md:` and `lg:` add what changes on wider screens (never `max-*` variants that undo a desktop layout). Designs draw the mobile artboard of each screen before the desktop one. Touch targets are at least 44px, the primary action stays reachable without horizontal scroll, and nothing depends on hover.
2. **shadcn first.** Use a shadcn component or a composition of them. A custom component is allowed only when no composition fits, and the design must say why.
3. **Theme tokens only.** Colors, radius and fonts come from `globals.css` through Tailwind classes (`bg-background`, `text-muted-foreground`, `border`, `rounded-lg`, `font-heading`, `chart-1`...). No hex values, arbitrary colors, custom radii or new fonts in features. A theme change is a change to `globals.css`, in its own `chore/` PR.
4. **Tailwind for layout.** Page structure, alignment, spacing and responsive behavior are Tailwind utilities on plain elements. No CSS files or inline styles in features.
5. **Patterns before screens.** A screen is built from the patterns below. A new recurring need becomes a new pattern here (in its own PR), not a one-off screen.
6. **Both themes, every width.** Every screen works in light and dark, from 360px up to wide desktop.
7. **Money and dates** follow `docs/CONVENTIONS.md`: amounts in minor units, formatted only at the edge, right-aligned with `tabular-nums`. Currencies come from `src/lib/money/currencies.ts` (seven, `JPY` without decimals) and amounts are shown with `formatMoney`; locales are `en-US` or `pt-BR`.
8. **Accessibility:** WCAG 2.2 AA. Every pattern lists its keyboard and screen-reader rules.

## Patterns

| Pattern | Use for |
|---|---|
| [App shell](design-system/patterns/app-shell.md) | sidebar with the features, top bar, content frame |
| [Sign-in](design-system/patterns/sign-in.md) | Google sign-in, first-run redirect |
| [Onboarding and wizards](design-system/patterns/wizard.md) | multi-step guided tasks, first run |
| [Empty states](design-system/patterns/empty-state.md) | first use, no results, not available; with loading and error |
| [Modals](design-system/patterns/modal.md) | short forms, confirmations, side details |
| [Floating information](design-system/patterns/floating-info.md) | tooltips, hover cards, popovers, explanations of totals |
| [Forms](design-system/patterns/forms.md) | fields, money and date inputs, validation |
| [Tables](design-system/patterns/data-table.md) | lists with filters, sorting, row details |
| [Charts](design-system/patterns/charts.md) | KPIs, trends, breakdowns, budgets |
| [Settings](design-system/patterns/settings.md) | profile, workspace, members, notifications, appearance |

## Claude Design

The same system is published as a private **Design System** artifact in Claude Design (tokens from `globals.css` and these patterns), so design canvases made by `/write-design` use it. The repository is the source of truth: when `globals.css` or a pattern changes, the artifact is updated from the repository, never the other way round. Its link is kept out of this public repository.

The v0 of the app (sign-in, onboarding, app shell with every known feature, empty states, forms, tables, charts and settings) is a clickable prototype in Claude Design, exported under [`docs/designs/v0-app-shell/`](designs/v0-app-shell/).
