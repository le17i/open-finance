# SPEC-002 · Onboarding, default currency and locale

| Field | Value |
|---|---|
| Status | Ready for ADR |
| Owner | @le17i |
| Linear | n/a |
| ADR | `docs/adr/0003-onboarding-default-currency-and-locale.md` (Accepted) |
| Area | Platform |
| Priority | P1 |
| Last updated | 2026-12-11 |

---

## 1. Problem

A person who signs in with Google for the first time has a user but no workspace (SPEC-001), so the app has nothing to show and no way to know which currency to use. Without a guided first run, they face an empty app and every feature would have to guess or ask for the currency again. This spec defines the first-run onboarding that creates the workspace and gives it a default currency, plus three settings: the workspace default currency (chosen once, changeable later, never converting existing money) and the user's locale, English (United States) or Portuguese (Brazil), which sets the language and the number and date format, and the user's default wallet, the one used when a transaction needs a bank account and none was chosen.

## 2. Who it is for

- **Primary persona:** a new user signing in for the first time, who will manage their own finances in their own workspace (in v0 one person has one workspace and is its only member).
- **Secondary persona:** the engineers and agents who build wallets, transactions, budgets and reports. They need one trusted place to read the workspace's default currency.
- **Context of use:** the first sign-in, on a phone or a desktop (mobile first); later, when the owner edits workspace settings, and every time a feature totals amounts or creates a wallet.

## 3. Goal and success metrics

| Goal | Metric | Target |
|---|---|---|
| New users finish onboarding in the same visit | % of new users that end onboarding with a workspace within 1 hour of first sign-in | >= 90% in the first 30 days after launch |
| New users end with real data | % of new users with at least one bank account within 24 hours of first sign-in (assumed) | >= 70% in the first 30 days after launch |
| Every workspace has a valid default currency | workspaces whose default currency is missing or not one of the seven supported currencies (automated checks) | 0, checked on every release |
| Changing the default never alters existing money | existing amounts whose value or currency changed after a default currency change (automated tests) | 0, checked on every release |
| Only people allowed to manage the workspace can change it | successful changes by a viewer or from another workspace (automated tests and audit) | 0, checked on every release |

## 4. Scope

### In scope
- First-run onboarding in the web app, mobile first, in three steps: (1) language and default currency, (2) first bank account, required, which becomes the default wallet, (3) done, with a summary and next-step links.
- User settings: one settings record per user, created at first sign-in, holding `preferred_locale`, `onboarding_complete_at` and `default_wallet`.
- The default wallet: set to the first wallet, changeable later, used for credit card invoice payments and investment movements when no wallet is chosen.
- A negative opening balance is accepted. A wallet balance that becomes negative emits an event that says where it came from: `onboarding` (the opening balance) or `after_onboarding` (a later change).
- Users without a workspace are always sent to onboarding; users with one never see it again.
- Onboarding progress is kept for the session and resumes where the user stopped.
- The user's locale, `en-US` or `pt-BR`: chosen in step 1 (pre-selected from the browser language, assumed), changeable later by the user, applied to all text, amounts and dates in the app.
- Creating the workspace, with its default currency, when onboarding finishes.
- A default currency on every workspace. Allowed values, the seven supported currencies: `USD`, `EUR`, `BRL`, `GBP`, `JPY`, `CAD` and `AUD` (assumed: the most widely used, with `USD`, `EUR` and `BRL` required).
- Choosing it when the workspace is created; `BRL` when none is given.
- Changing it later, by the workspace owner or an admin.
- Reading it from the current context, so features and screens can use it.
- Existing workspaces get `BRL`.

### Out of scope
- The Settings screen (Workspace and Appearance tabs); the currency change is delivered as behavior here, the screen has its own design.
- Naming the workspace, invites and workspace switching (one person, one workspace).
- Creating cards, investments or transactions during onboarding; only the first bank account.
- The "Family" scope: shown disabled for now (one member per workspace); the first account is always "Only me".
- Converting or rewriting existing amounts, and exchange rates.
- Currencies other than the seven supported ones.
- Any MCP tool or other LLM-facing surface; it is not needed for now.
- Locales other than `en-US` and `pt-BR`, and translating user-written content (wallet names, notes).
- Locale in emails and agent reports (assumed: decided in their own specs).
- Per-wallet or per-transaction currency rules; they belong to the wallets and transactions specs.
- Members, invites and role assignment (SPEC-001).

## 5. User stories

| ID | As a… | I want… | So that… |
|---|---|---|---|
| US-0 | new user | to be guided through a short first-run onboarding | I get a usable workspace and know what to do next |
| US-6 | new user | to add my first bank account during onboarding | I start with a real wallet and my first balance |
| US-9 | user | a default wallet used for credit card invoice payments and investment movements | I do not pick a bank account every time |
| US-7 | user | to use the app in English (United States) or Portuguese (Brazil) | text, amounts and dates read naturally to me |
| US-8 | user | to change my language and format later | I am not locked into my first choice |
| US-1 | new user | to pick a default currency when my workspace is created, or get `BRL` if I do not pick | totals and new wallets start in the right currency |
| US-2 | workspace owner or admin | to change the default currency later | the workspace follows my needs without losing history |
| US-3 | workspace viewer | to read the default currency but not change it | I see correct totals and cannot alter settings |
| US-4 | feature builder | the default currency in the current context | I never guess it or trust a value from input |


## 6. Acceptance criteria

```gherkin
# AC-17 (US-0)
Given a signed-in user with no workspace
When they open any page of the app
Then they are sent to onboarding at step 1
```

```gherkin
# AC-18 (US-0)
Given a signed-in user who already has a workspace
When they open onboarding
Then they are sent to the dashboard and nothing is created
```

```gherkin
# AC-19 (US-0)
Given a user at step 2 of onboarding who closes the app
When they come back in the same session
Then onboarding resumes at step 2 with their earlier choices
```

```gherkin
# AC-20 (US-0)
Given a user who completes the currency step and the account step
When they finish on the done step
Then their workspace is created with the chosen currency, they are its owner, their first account exists and is their default wallet, onboarding is marked complete, and they land on the dashboard
```

```gherkin
# AC-21 (US-0)
Given a user at the done step
When creating the workspace fails
Then they stay on the done step with a clear error, can retry, and nothing is half created
```

```gherkin
# AC-22 (US-0)
Given a user using a 360px wide phone
When they go through the three steps
Then every step is usable without horizontal scrolling and is reachable by keyboard and screen reader
```

```gherkin
# AC-23 (US-6)
Given a user at step 2
When they enter a name, an institution and an opening balance
Then the account is created as a bank account in the new workspace, in the default currency, with that opening balance, when onboarding finishes
And it is the user's only choice of scope: "Only me" (the "Family" option is shown disabled)
```

```gherkin
# AC-24 (US-6)
Given a user at step 2
When they try to continue without a wallet (no skip option exists)
Then they stay on step 2 and cannot finish onboarding
```

```gherkin
# AC-25 (US-6)
Given a user at step 2 with an empty name, an empty institution or an invalid balance
When they continue
Then they stay on step 2 with an error on the field
```

```gherkin
# AC-34 (US-6)
Given a user at step 2 who enters a negative opening balance such as -250.00
When they finish onboarding
Then the account is created with that negative balance
```

```gherkin
# AC-35 (US-6)
Given an account created with a negative opening balance
When onboarding finishes
Then exactly one "wallet balance negative" event is emitted with source "onboarding", carrying the workspace, the wallet, the currency and the amount, and no event is emitted for a zero or positive balance
```

```gherkin
# AC-41 (US-6)
Given a wallet whose balance is zero or positive
When a later change makes its balance negative
Then one "wallet balance negative" event is emitted with source "after_onboarding"
And no further event is emitted while the balance stays negative
```

```gherkin
# AC-42 (US-6)
Given a wallet whose balance is negative
When a later change brings it back to zero or positive
Then one "wallet balance recovered" event is emitted, so the time spent negative can be measured
```

```gherkin
# AC-36 (US-9)
Given a user who finishes onboarding
When the first wallet is created
Then their default wallet is that wallet
```

```gherkin
# AC-37 (US-9)
Given a user with two bank accounts
When they choose the other one as their default wallet
Then it becomes the default wallet and is used from then on
```

```gherkin
# AC-38 (US-9)
Given a user
When they try to set as default wallet a wallet that is a credit card, an investment, from another workspace, or does not exist
Then the request is rejected and the default wallet does not change
```

```gherkin
# AC-39 (US-9)
Given a credit card invoice payment or an investment movement created without a chosen bank account
When the transaction is saved
Then it uses the user's default wallet, and when none is set it asks the user to choose one
```

```gherkin
# AC-40 (US-0)
Given a user signing in for the first time, or an existing user with no settings
When they sign in
Then one settings record exists for them, with no locale, no default wallet and onboarding not complete
And signing in again never creates a second record or changes their values
```

```gherkin
# AC-1 (US-1)
Given a signed-in user with no workspace
When they create a workspace and choose "USD"
Then the workspace is created with default currency "USD"
```

```gherkin
# AC-2 (US-1)
Given a signed-in user with no workspace
When they create a workspace without choosing a currency
Then the workspace is created with default currency "BRL"
```

```gherkin
# AC-3 (US-1)
Given a signed-in user with no workspace
When they create a workspace with a currency that is not one of the seven supported ones
Then the request is rejected with a validation error
And no workspace is created
```

```gherkin
# AC-4 (US-1)
Given a user who already created a workspace with "USD"
When the creation is repeated (double submit or retry) with "BRL"
Then still one workspace exists
And its default currency stays "USD"
```

```gherkin
# AC-5 (US-2)
Given a workspace with default currency "BRL" and an owner
When the owner changes it to "USD"
Then the default currency is "USD"
And the change is returned on the next read of the workspace
```

```gherkin
# AC-6 (US-2)
Given a workspace with default currency "BRL" and an admin
When the admin changes it to "USD"
Then the default currency is "USD"
```

```gherkin
# AC-7 (US-2)
Given a workspace that has wallets and transactions in "BRL"
When the owner changes the default currency to "USD"
Then every existing wallet, transaction and amount keeps its value and its own currency
And wallets created afterwards default to "USD"
```

```gherkin
# AC-8 (US-2)
Given an owner
When they change the default currency to a value that is not one of the seven supported ones
Then the request is rejected with a validation error
And the default currency does not change
```

```gherkin
# AC-9 (US-3)
Given a viewer in a workspace
When they try to change the default currency
Then the request is rejected as forbidden
And the default currency does not change
```

```gherkin
# AC-10 (US-3)
Given a viewer in a workspace
When they read the workspace
Then they see its default currency
```

```gherkin
# AC-11 (US-4)
Given a signed-in user in a workspace
When a request resolves the current context
Then the context includes the workspace's default currency
```

```gherkin
# AC-12 (US-4)
Given a user who belongs to workspace A and sends the id of workspace B
When they try to change the default currency
Then workspace A is the only one considered, taken from the session
And workspace B is never changed
```

```gherkin
# AC-13 (US-2)
Given a request with no valid session
When it tries to change the default currency
Then it is rejected as unauthenticated
```

```gherkin
# AC-26 (US-7)
Given a new user whose browser language is Portuguese (Brazil)
When onboarding step 1 opens
Then "Português (Brasil)" is pre-selected and the step is shown in Portuguese
```

```gherkin
# AC-27 (US-7)
Given a new user whose browser language is not Portuguese
When onboarding step 1 opens
Then "English (United States)" is pre-selected
```

```gherkin
# AC-28 (US-7)
Given a user at step 1
When they pick another language
Then the onboarding text switches to it at once, and their choice is saved with their account when onboarding finishes
```

```gherkin
# AC-29 (US-7)
Given a user with locale "pt-BR" and a wallet balance of 1234.56 in "USD"
When the amount is shown
Then it reads "US$ 1.234,56", and with "en-US" it reads "$1,234.56"
```

```gherkin
# AC-30 (US-7)
Given a user with locale "pt-BR" and another with "en-US" in the same workspace
When both open the same screen
Then each sees their own language and format, and the same stored amounts and dates
```

```gherkin
# AC-31 (US-8)
Given a signed-in user
When they change their locale in Settings
Then the app switches language and format at once and keeps it on every device they sign in on
```

```gherkin
# AC-32 (US-8)
Given a signed-in user
When they try to save a locale other than "en-US" or "pt-BR"
Then the request is rejected with a validation error and the locale does not change
```

```gherkin
# AC-33 (US-7)
Given a user changes their locale
When the workspace default currency is read
Then it is unchanged (locale and currency are independent)
```

## 7. Business rules

- **BR-1:** every workspace has exactly one default currency, always one of the seven supported currencies (`USD`, `EUR`, `BRL`, `GBP`, `JPY`, `CAD`, `AUD`). A workspace never has none.
- **BR-2:** the default is `BRL` when none is chosen at creation and for workspaces that existed before this feature.
- **BR-3:** the default currency is a workspace setting, not a unit of money. Every stored amount keeps its own currency code, in integer minor units, and is never converted or rewritten when the default changes.
- **BR-4a:** every currency has its own number of minor-unit digits (ISO 4217; for example `JPY` has none), and amounts are stored and formatted accordingly.
- **BR-4:** changing the default affects only what happens afterwards: totals shown in that currency and wallets created from then on. Whether a total mixes currencies is decided by the features that compute totals, not here.
- **BR-5:** only the owner and admins can change the default currency; a viewer can only read it.
- **BR-6:** the workspace to read or change always comes from the session, never from input.
- **BR-7:** the supported currencies are defined in one place and every layer (validation and storage) agrees with it.
- **BR-8:** a currency change is recorded as a workspace event without personal data (for the observability section of the ADR).
- **BR-9:** the workspace and its default currency are created together, in one go, when the user finishes onboarding; abandoning onboarding creates nothing.
- **BR-10:** a user has one workspace in v0, so onboarding runs at most once per user.
- **BR-11:** the first account is a bank account in the default currency chosen in the same onboarding; its opening balance is an exact amount in minor units, and zero or negative is allowed.
- **BR-16:** a user has exactly one settings record: `preferred_locale` (`en-US` or `pt-BR`), `onboarding_complete_at` (empty until onboarding finishes) and `default_wallet` (empty or a bank account wallet of the user's workspace). Users can read and change only their own, and permissions never depend on it.
- **BR-17:** the default wallet is only a bank account wallet; it is the default source for credit card invoice payments and investment movements, and the user can choose another wallet on each transaction (assumed).
- **BR-18:** a wallet balance going from zero or positive to negative emits an internal "wallet balance negative" event with its source (`onboarding` or `after_onboarding`); going back to zero or positive emits "wallet balance recovered". The events exist so later features can act on them (for example a credit offer in onboarding, an alert after onboarding, or an offer when a balance stays negative for weeks). They are not sent to third parties, and any such use needs its own spec and the user's consent.
- **BR-19:** this spec defines the events and emits them for the opening balance; the wallets and transactions features emit them for later changes, using the same rules.
- **BR-12:** the supported locales are `en-US` and `pt-BR`, defined in one place; every user has exactly one, never empty.
- **BR-13:** locale is a per-user preference, not a workspace setting; it changes only how things are shown (language, number and date format), never what is stored.
- **BR-14:** locale and default currency are independent: a `pt-BR` user can have a `USD` workspace and the reverse.
- **BR-15:** every user-facing string exists in both languages; a missing translation fails the checks instead of showing the other language.
- **Term:** "default currency" means the workspace setting; "locale" means the per-user language and format preference.

## 8. Edge cases and errors

| Situation | Expected behavior |
|---|---|
| Currency is missing, empty or in lower case | missing: `BRL` at creation (AC-2); invalid values rejected (AC-3, AC-8) |
| Setting the same currency as today | succeeds with no visible change |
| Two changes at the same time | last write wins; the result is always one of the supported currencies |
| Workspace creation retried with a different currency | the first result stays (AC-4) |
| Workspace has wallets in other currencies than the new default | nothing is converted (AC-7) |
| Existing workspace before this feature | `BRL` (BR-2) |

| User refreshes mid-way | resumes at the step they were on (AC-19) |
| Double click on Finish | one workspace, one account (AC-4, AC-20) |
| User opens onboarding with a workspace already | sent to the dashboard (AC-18) |
| Opening balance is zero or negative | both allowed; negative emits the event with source "onboarding" (AC-34, AC-35) |
| Default wallet is deleted or archived later | default wallet becomes empty and the user is asked to choose another when needed (assumed; owned by the wallets spec) |
| Family option clicked | disabled, nothing happens |
| Account name or institution blank | validation error on the step (AC-25) |
| Unsupported locale from the browser or input | falls back to `en-US` when pre-selecting (AC-27); rejected when saved (AC-32) |
| User has no saved locale yet (existing user) | `en-US` until they choose (assumed) |
| Currency with no minor unit (`JPY`) | opening balance and amounts have no decimals (BR-4a) |
| Stored value somehow outside the supported list | blocked by storage rules, so it cannot exist (BR-7) |

## 9. Experience

Mobile first: designed for a 360px phone, then wider screens. The detailed design is written afterwards with `/write-design SPEC-002`, starting from the v0 prototype and handoff (`docs/designs/v0-app-shell/handoff.md`, 3.2). Steps: language and currency, first account (required, "Family" disabled), done with next-step links (add a card, track a bill, set a budget). Back and Continue on each step, no skip.

### Flow diagram

```mermaid
flowchart TD
  A([First sign-in, no workspace]) --> B[Step 1: choose currency]
  B --> C[Step 2: first account]
  C -- Continue --> D[Step 3: done]
  D --> E{Finish}
  E -- error --> D
  E -- ok --> F[Workspace, first wallet and settings created]
  F --> G([Dashboard])
  G --> H[Owner or admin changes currency later]
  H --> I{Role allows and value valid?}
  I -- no --> J[Rejected, nothing changes]
  I -- yes --> K[New default; existing amounts untouched]
```

```mermaid
stateDiagram-v2
  [*] --> NoWorkspace: first sign-in
  NoWorkspace --> Currency: open app
  Currency --> FirstAccount: Continue
  FirstAccount --> Currency: Back
  FirstAccount --> Done: Continue
  Done --> FirstAccount: Back
  Done --> HasWorkspace: Finish
  HasWorkspace --> [*]
```

## 10. Affected surfaces

- [x] Web app (dashboard / screens): the onboarding flow (AC-17 to AC-30, AC-34 to AC-36); the Settings screen (currency, language, default wallet) has its own design and calls AC-5 to AC-10, AC-31 to AC-33 and AC-37 to AC-38
- [ ] MCP server (tools for LLMs): not in this spec
- [ ] Emails (Resend)
- [ ] Scheduled jobs / events (Inngest)
- [ ] Agent-generated reports

## 11. Privacy, security and data

- **Data:** the user's settings (locale, onboarding completion, default wallet; not sensitive), one setting per workspace (one of seven currencies, not personal data) and, during onboarding, the user's first account name, institution and opening balance (financial data, visible only to the workspace). The negative-balance event carries financial data and stays internal.
- **Access:** members read it; owner and admin change it; a viewer cannot; nobody outside the workspace can read or change it.
- **Third parties:** none.
- **Retention:** it lives and is deleted with the workspace.
- **Tampering:** values and workspace ids from input are never trusted (BR-6, BR-7).

## 12. Dependencies and risks

- **Depends on:** SPEC-001 (workspaces, context, roles; ADR-0001 owns workspace creation). If ADR-0001 is not implemented yet, this lands right after its data-model phase.
- **Also depends on:** the wallets spec (not written yet; it should be the next spec) for creating the first account and for what a wallet is. The ADR can deliver currency, locale and settings first, and the first-wallet step once wallets exist.
- **Used by (later):** wallets, transactions, budgets, reports.
- **Risks:** the setting can be read as "convert my money", so the UI must say that existing amounts keep their currency (UI copy, in the design). Features that total mixed currencies must decide their own rule.

## 13. Open questions

- [ ] Confirm the user settings in this spec: `preferred_locale`, `onboarding_complete_at`, `default_wallet` only (my recommendation; Settings in the v0 prototype also shows notifications, theme and default context, which can arrive with their own features).
- [ ] The negative-balance events carry the amount and stay internal (assumed). Which actions use them (credit offer, alert) are future specs.
- [ ] The default wallet is per user; with one workspace per user this is the same as per workspace (assumed).
- [ ] Emails and reports follow the user's locale later (assumed; decided in their own specs).
- [ ] Confirm the seven currencies (`USD`, `EUR`, `BRL`, `GBP`, `JPY`, `CAD`, `AUD`; the last four are my pick), and that `docs/DOMAIN.md` and `docs/CONVENTIONS.md`, which still say BRL and USD only, are updated with this feature.

Notes for the ADR (not product decisions):
- Column as `text` with a check or a Postgres enum, for seven currencies; one `SUPPORTED_CURRENCIES` constant and Zod schema shared with a test proving it matches storage.
- Onboarding completion saved in the user's settings as `settings.onboarding_complete_at` (nullable date), set when the finish action creates the workspace and the first wallet, atomically; progress before that is kept for the session. The settings record is created at first sign-in and also for existing users; `settings.default_wallet` references a bank account wallet with a check.
- The "wallet balance negative" and "wallet balance recovered" events, with a `source` field, go through the project's event layer (Inngest), with no names or institution in the payload.
- Locale saved in the user's settings as `settings.preferred_locale` (never read from `user_metadata` for permissions); follow the Next.js internationalization guide for routing and message catalogs, with a check that both languages have every key; formatting through `Intl`.
- Extend `create_workspace` with an optional currency, and add a settings update service and Server Action with a role check and RLS.
- Expose the currency in the context. No MCP work in this spec.
- Audit plan: currency tampering, viewer updates, cross-workspace updates. Observability: an event on change, no personal data.
- pgTAP for storage rules and policies, unit tests for the schema, integration tests for the actions.

## 14. `Ready for ADR` checklist

- [x] Problem, persona and metric defined
- [x] Every story has at least one acceptance criterion
- [x] Edge cases listed
- [x] Flow diagram added where it helps (and a state diagram for every status defined; this spec defines no statuses)
- [x] Privacy section filled in
- [x] No blocking open questions
