# App shell

The frame every signed-in screen lives in: a sidebar with the features, a top bar with the page title and actions, and the page content.

## When to use
Every route under the signed-in app. Sign-in and onboarding screens do not use it (they use a centered single-column layout).

## Composition (shadcn + Tailwind)
- `Sidebar` (`SidebarProvider`, `SidebarHeader`, `SidebarContent`, `SidebarGroup`, `SidebarMenu`, `SidebarMenuButton`, `SidebarFooter`, `SidebarTrigger`), collapsible to icons on desktop and a `Sheet` on mobile.
- Header: workspace name and a `DropdownMenu` (workspace, theme, sign out) in `SidebarFooter`, with `Avatar`.
- Top bar: `SidebarTrigger`, `Breadcrumb`, page title (`font-heading`), primary action `Button` on the right.
- Content: Tailwind only, `mx-auto w-full max-w-6xl p-4 md:p-6 flex flex-col gap-6`.

## Navigation (sidebar groups, in order)
| Group | Item | Route | Icon (lucide) |
|---|---|---|---|
| Overview | Dashboard | `/` | `LayoutDashboard` |
| Money | Wallets | `/wallets` | `Wallet` |
| Money | Transactions | `/transactions` | `ArrowLeftRight` |
| Money | Bills | `/bills` | `CalendarClock` |
| Plan | Budgets | `/budgets` | `PiggyBank` |
| Plan | Goals | `/goals` | `Target` |
| Insights | Reports | `/reports` | `ChartLine` |
| Footer | Settings | `/settings` | `Settings` |

A feature that is not built yet is still listed, and its route shows the empty-state pattern.

## Rules
- One primary action per page, in the top bar. Secondary actions go in a `DropdownMenu`.
- The active item uses `isActive` on `SidebarMenuButton`; never color alone (the item is also bold).
- Context switch (`me` / `family`, see `docs/DOMAIN.md`) is a `ToggleGroup` in the top bar on pages that show money.
- Never sticky or `100vh` layouts in content; the page scrolls.

## Accessibility
`nav` landmark with `aria-label="Main"`, skip link to `main`, `aria-current="page"` on the active item, the trigger has `aria-label="Toggle sidebar"`.
