# DES-000 · App shell v0 · Handoff

| Field | Value |
|---|---|
| Status | In review |
| Spec | none: v0 of the app shell, the reference every feature design starts from. Sign-in follows SPEC-001 |
| Prototype | Claude Design canvas "Open Finance v0 · App shell" (private; ask the owner for access) |
| Design system | `docs/DESIGN_SYSTEM.md`, theme `src/app/globals.css` |
| Last updated | 2026-12-10 |

---

## 1. Scope

The frame of the whole app and one example of each pattern, with mock data:

- Sign-in (Google only) and first-run onboarding.
- App shell: sidebar with every known feature, top bar, content frame.
- Main screens: dashboard (charts and KPIs), wallets (table and add modal), transactions (filters, table, side sheet, delete confirmation), settings.
- Features not built yet: bills, budgets, goals (first-use empty states) and reports (not available yet).

Not designed here: the real behavior of each feature (each gets its own spec and design), MCP, emails, jobs.

## 2. Navigation map

```mermaid
flowchart LR
  SI[Sign in] -->|Continue with Google, first time| OB[Onboarding]
  SI -->|returning user| DB
  OB -->|Go to dashboard| DB[Dashboard]
  subgraph Shell[App shell sidebar]
    DB --- WA[Wallets]
    DB --- TX[Transactions]
    DB --- BI[Bills]
    DB --- BU[Budgets]
    DB --- GO[Goals]
    DB --- RE[Reports]
    DB --- SE[Settings]
  end
  SE -->|Sign out| SI
```

| Sidebar group | Item | Route | Artboard |
|---|---|---|---|
| Overview | Dashboard | `/` | `prototype/Dashboard.dc.html` |
| Money | Wallets | `/wallets` | `prototype/Wallets.dc.html` |
| Money | Transactions | `/transactions` | `prototype/Transactions.dc.html` |
| Money | Bills | `/bills` | `prototype/Bills.dc.html` |
| Plan | Budgets | `/budgets` | `prototype/Budgets.dc.html` |
| Plan | Goals | `/goals` | `prototype/Goals.dc.html` |
| Insights | Reports | `/reports` | `prototype/Reports.dc.html` |
| Footer | Settings | `/settings` | `prototype/Settings.dc.html` |

Sign-in is `/sign-in` (`prototype/Main.dc.html`), onboarding `/onboarding` (`prototype/Onboarding.dc.html`).

## 3. Screens

### 3.1 Sign in · `/sign-in`

| | |
|---|---|
| Artboard | `prototype/Main.dc.html` |
| Patterns | sign-in |
| Layout | full-height `bg-muted`, centered column `max-w-sm`, `Card` with centered content, `gap-5` |
| Components | `Card`, logo tile (`bg-primary`, lucide `Wallet`), `Button variant="outline"` full width with the Google mark, `Alert variant="destructive"` |
| Interactions | "Continue with Google" starts Supabase OAuth; first sign-in goes to onboarding, a returning user to the dashboard |
| States | idle; pending ("Redirecting to Google…", disabled); error ("Sign-in was cancelled or failed. Try again." above the button) |
| Copy | "Welcome to Open Finance" · "Wallets, bills, budgets and reports for you or your family. Sign in to continue." · "First time here? Signing in creates your workspace." |

### 3.2 Onboarding · `/onboarding`

| | |
|---|---|
| Artboard | `prototype/Onboarding.dc.html` |
| Patterns | wizard, forms |
| Layout | `bg-muted`, centered `Card` `max-w-xl`; header with "Step N of 3", step labels and `Progress`; footer with Back (ghost) left, Skip (link) and Continue right |
| Steps | 1 Currency: `RadioGroup` as cards (BRL, USD; the only supported currencies). 2 First account: name, institution, opening balance (`InputGroup` with currency addon), scope as radio cards "Only me" / "Family"; skippable. 3 Done: summary `dl` and "What's next" links (add a credit card, track a bill, set a budget) |
| Interactions | Continue moves forward, Back returns, Skip jumps to Done with "Skipped" in the summary, "Go to dashboard" finishes |
| States | validation keeps the step; finish pending disables the button (not drawn) |
| Accessibility | "Step N of 3" in a polite live region; the current step label has `aria-current="step"`; focus to the step heading on change |

### 3.3 App shell (every signed-in screen)

| | |
|---|---|
| Artboard | `prototype/Sidebar.dc.html` (shared), used by every screen |
| Patterns | app shell |
| Layout | `SidebarProvider` + `Sidebar` (248px, collapsible to icons; `Sheet` on mobile) + `SidebarInset`; top bar `h-15 border-b px-6` with title (`text-2xl font-heading`), page tools and one primary action; content `mx-auto max-w-6xl p-6 flex flex-col gap-6` |
| Sidebar | header: product mark and workspace name; groups Overview, Money, Plan, Insights (section 2); footer: Settings, then the user (avatar initials, name, role) with a sign-out icon button |
| States | active item: `isActive` (bold + `bg-sidebar-accent`) and `aria-current="page"` |

### 3.4 Dashboard · `/`

| | |
|---|---|
| Artboard | `prototype/Dashboard.dc.html` |
| Patterns | charts, floating information, tables, empty states |
| Top bar | context `ToggleGroup` Me / Family (switches all numbers), period button "December 2026", primary "Add transaction" |
| Row 1 | four KPI `Card`s in `grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4`: Money in hand (with info `Button` opening a `Popover` "How is this calculated?" that lists each bank account and links to Wallets), Spent this month (change vs last month), Income this month, Invested (yield this month) |
| Row 2 | two cards in `grid md:grid-cols-2 gap-4`: "Income and spending" grouped `BarChart` (last 6 months, `chart-2` income, `chart-4` spending, legend); "Spending by category" horizontal bars (`chart-3`) with amounts right-aligned |
| Row 3 | "Recent transactions" (5 rows, "View all" to Transactions) and "Upcoming bills" showing the compact empty state "No bills yet" with "Add a bill" |
| Data | `mock-data.json` → `dashboard.me`, `dashboard.family`, `transactions` |
| States | loading: skeletons per card; error per card; the bills card shows the section empty state |

### 3.5 Wallets · `/wallets`

| | |
|---|---|
| Artboard | `prototype/Wallets.dc.html` |
| Patterns | tables, modals, forms |
| Top bar | primary "Add wallet" |
| Content | three KPI cards (money in hand, open card invoices, invested); `Table` with columns Wallet (name + detail line), Kind (`Badge` outline), Who can see it, Balance (right, `tabular-nums`), row actions `DropdownMenu` |
| Add wallet | `Dialog` (Drawer on mobile): Kind as radio cards (Bank account, Credit card, Investment); Name (required, "Enter a name for the wallet."); for cards "Statement closes on day" and "Invoice due on day" `Select`s, otherwise "Opening balance" with currency addon; "Who can see it?" `Select` (Only me / Every member); Cancel + "Add wallet" |
| After submit | dialog closes, toast "“<name>” added", the row appears |
| Data | `mock-data.json` → `wallets` |

### 3.6 Transactions · `/transactions`

| | |
|---|---|
| Artboard | `prototype/Transactions.dc.html` |
| Patterns | tables, modals (Sheet, AlertDialog), empty states |
| Toolbar | search `Input` with icon, type `ToggleGroup` (All, Income, Outcome), wallet `Select`, period button; active filters as `Badge`s with "Clear filters" |
| Table | Date, Description, Category, Wallet, Status (`Badge`: Paid outline, Received secondary), Amount (`+`/`−`, right); footer "Showing N of M transactions" and Previous/Next |
| Row click | opens a right `Sheet`: description, amount (large), `dl` with date, wallet, category, status, repeats, visible to; Note `Textarea`; Delete (destructive) and "Save changes" |
| Delete | `AlertDialog` "Delete “<name>”?" · "The transaction is removed from <wallet> and from your reports. This cannot be undone." · Cancel / Delete |
| States | no results: empty state "No results" + "Clear filters"; loading: skeleton rows |
| Data | `mock-data.json` → `transactions` |

### 3.7 Bills, Budgets, Goals · `/bills`, `/budgets`, `/goals`

| | |
|---|---|
| Artboards | `prototype/Bills.dc.html`, `Budgets.dc.html`, `Goals.dc.html`, all from `prototype/EmptyPage.dc.html` |
| Patterns | empty states (first use), with loading and error variants (tweak "view") |
| Content | shadcn `Empty`: feature icon, title, one sentence, primary action that matches the top bar action |
| Copy | Bills: "No bills yet" · "Add rent, utilities and subscriptions with their due dates, and get a reminder before each one." · "Add bill". Budgets: "No budgets yet" · "Set a monthly limit per category and see how much is left before the month ends." · "Create budget". Goals: "No goals yet" · "Save for a trip, an emergency fund or a new laptop, and follow your progress every month." · "Create goal" |
| Loading | skeleton card; Error: destructive-bordered card "We couldn't load <feature>." with "Try again" |

### 3.8 Reports · `/reports`

Same template, "not available" kind: "Reports are coming soon" · "Monthly reports written by AI agents, with your spending trends and what changed. They will also arrive by email." · no primary action, "Back to dashboard".

### 3.9 Settings · `/settings`

| | |
|---|---|
| Artboard | `prototype/Settings.dc.html` |
| Patterns | settings, forms |
| Layout | `Tabs` (Profile, Workspace, Members, Notifications, Appearance), content `max-w-3xl` |
| Profile | avatar, name and email from Google (read-only), "Sign out" |
| Workspace | name, default currency, default context; "Save changes" enabled only when dirty; "Danger zone" card with disabled "Delete workspace" (not available yet) |
| Members | table Member / Role (`Badge`) / Can; "Invite member" disabled (invites come later); roles explained below |
| Notifications | `Switch` rows (Bill reminders, Weekly report, Budget alerts), saved on change with a toast |
| Appearance | Theme: Light / Dark / System radio cards, switches at once. "Language and format" `Select`: English (United States) `en-US` or Português (Brasil) `pt-BR`, with a live example of an amount and a date; saved on change with a toast |

## 4. Flows

```mermaid
stateDiagram-v2
  [*] --> SignIn
  SignIn --> Pending: Continue with Google
  Pending --> Error: cancelled or failed
  Error --> Pending: try again
  Pending --> Onboarding: first sign-in
  Pending --> Dashboard: returning user
  state Onboarding {
    [*] --> Currency
    Currency --> FirstAccount: Continue
    FirstAccount --> Currency: Back
    FirstAccount --> Done: Continue
    FirstAccount --> Done: Skip for now
    Done --> FirstAccount: Back
  }
  Onboarding --> Dashboard: Go to dashboard
```

```mermaid
flowchart TD
  T[Transactions table] -->|row click| S[Sheet: details]
  S -->|Save changes| T
  S -->|Delete| C{AlertDialog}
  C -->|Cancel| S
  C -->|Delete| T
  T -->|filters match nothing| E[Empty: No results]
  E -->|Clear filters| T
```

## 5. States

| Screen or region | Empty | Loading | Error | Success | Other |
|---|---|---|---|---|---|
| Sign in | n/a | pending button | destructive alert | redirect | — |
| Dashboard cards | section empty state | skeleton per card | alert per card | data | Me/Family context |
| Wallets table | first use: "No wallets yet" + Add wallet (assumed, not drawn) | skeleton rows | alert in card | toast after add | name validation in the dialog |
| Transactions table | No results + Clear filters | skeleton rows | alert in card | rows | sheet, delete confirmation |
| Bills, Budgets, Goals | first-use empty state | skeleton card | error card | — | — |
| Reports | not available | — | — | — | — |
| Settings | — | — | toast on save failure (assumed) | toast | Save disabled until dirty |

## 6. Components to add

`src/components/ui` has only `button`. Add: `sidebar`, `card`, `badge`, `table`, `dialog`, `drawer`, `alert-dialog`, `sheet`, `popover`, `tooltip`, `toggle-group`, `tabs`, `switch`, `radio-group`, `select`, `input`, `input-group`, `textarea`, `field`, `label`, `progress`, `skeleton`, `empty`, `alert`, `avatar`, `dropdown-menu`, `breadcrumb`, `sonner`, `chart`, `calendar`, `separator`. No custom components.

## 7. Forms

| Form | Field | Control | Required | Validation and message | Default |
|---|---|---|---|---|---|
| Onboarding 1 | Default currency | RadioGroup cards | yes | — | BRL |
| Onboarding 2 | Account name | Input | yes | "Enter a name for the account." (assumed) | — |
| Onboarding 2 | Institution | Input | no | — | — |
| Onboarding 2 | Opening balance | InputGroup, decimal | no | "Enter a valid amount." (assumed) | 0 |
| Onboarding 2 | Who can see it | RadioGroup cards | yes | — | Only me |
| Add wallet | Kind | RadioGroup cards | yes | — | Bank account |
| Add wallet | Name | Input | yes | "Enter a name for the wallet." | — |
| Add wallet | Closing day, due day | Select 1–31 | cards only | — | 8, 15 |
| Add wallet | Opening balance | InputGroup | no | "Enter a valid amount." (assumed) | 0 |
| Add wallet | Who can see it | Select | yes | — | Only me |
| Settings workspace | Name, currency (BRL or USD), context | Input, Select, Select | name yes | "Enter a workspace name." (assumed) | current |
| Settings appearance | Language and format | Select (`en-US`, `pt-BR`) | yes | — | browser language if supported, else `en-US` (assumed) |

## 8. Money, dates and copy rules

- Supported currencies: `BRL` and `USD` (the workspace default currency is one of them). Supported locales: `en-US` and `pt-BR`.
- Amounts formatted with `Intl.NumberFormat(locale, { style: 'currency', currency })`: `en-US` shows `R$ 12,480.00` / `$12,480.00`, `pt-BR` shows `R$ 12.480,00` / `US$ 12.480,00`. Right-aligned, `tabular-nums`, Roboto for KPI amounts.
- Income `+`, outcome `−` (U+2212). Card wallet balance shows the open invoice as negative.
- Dates with `Intl.DateTimeFormat(locale)`: in tables month + day (`Dec 5` / `5 de dez.`), in details with the year (`Dec 5, 2026` / `5 de dez. de 2026`).
- Sentence case everywhere; buttons are verb + object.

## 9. Accessibility

- Skip link to `main`; `nav aria-label="Main"`; `aria-current="page"` on the active item.
- Dialogs: focus to the first field, trap, Escape closes, focus back to the trigger. AlertDialog focuses Cancel.
- Info buttons and icon buttons have `aria-label`; the "How is this calculated?" popover moves focus inside.
- Toggle groups and tabs use `aria-selected`/`aria-pressed`; switches use `role="switch"` with `aria-checked` and a label.
- Status badges carry text; charts have a text alternative (the bars chart has an `aria-label` summary).

## 10. Mock data

`mock-data.json`: user, workspace, four wallets (two bank accounts, one card, one investment), nine December transactions (one internal movement), dashboard aggregates for `me` and `family` (six months of income and spending, spending by category), notification settings. Amounts in minor units (BRL cents). The totals match the transactions (December spending R$ 3,215.40 = the sum of December outcomes on bank and card wallets).

## 11. Assumptions and open questions

- (decided) Workspace default currency is BRL or USD; locales are `en-US` and `pt-BR`.
- (assumed) The locale is a per-user preference (Settings, Appearance), not per workspace; it changes number and date format and, once translations exist, the UI language. The prototype copy is English; the `pt-BR` translation is not designed yet.
- (assumed) Onboarding asks for a default currency and a first bank account, and is skippable after step 1. SPEC-001 only creates the workspace; onboarding needs its own spec.
- (assumed) Workspace name, default currency and default context are editable in Settings; SPEC-001 lists editing the workspace name as out of scope.
- (assumed) Routes `/`, `/wallets`, `/transactions`, `/bills`, `/budgets`, `/goals`, `/reports`, `/settings`, `/sign-in`, `/onboarding`.
- Open: is the context toggle (Me / Family) global in the top bar, or per page?
- Not drawn: the empty state of Wallets and Transactions on first use, and mobile artboards. The v0 predates the mobile-first rule: its artboards are desktop pages, and mobile behavior is only described per pattern. Mobile artboards are owed before these screens are implemented.

## 12. Handoff checklist

- [x] Every screen of the prototype has a section in 3, with its artboard file.
- [x] Every element maps to a shadcn component or a Tailwind layout; no custom components.
- [x] Every form has fields, validation and messages (7), with assumed messages marked.
- [x] Empty, loading and error exist for every data-driven region (5).
- [ ] Mobile behavior drawn for every screen (described, not drawn).
- [x] `mock-data.json` uses minor units and fictional data only.
- [x] No prototype link, session id or personal data in the repository.

## Prototype source

`prototype/` holds the exported artboards (`*.dc.html`, Claude Design's HTML format, with `of.css`, a static rendition of the shadcn theme). They are a reference for layout, copy and interactions, not code to copy: the app uses the real shadcn components and Tailwind.
