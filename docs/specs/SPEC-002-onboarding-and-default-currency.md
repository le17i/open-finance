# SPEC-002 · Onboarding, default currency and locale

| Field | Value |
|---|---|
| Status | Ready for ADR |
| Owner | @le17i |
| Linear | n/a |
| ADR | pending |
| Area | Platform |
| Priority | P1 |
| Last updated | 2026-12-11 |

---

## 1. Problem

A person who signs in with Google for the first time has a user but no workspace (SPEC-001), so the app has nothing to show and no way to know which currency to use. Without a guided first run, they face an empty app and every feature would have to guess or ask for the currency again. This spec defines the first-run onboarding that creates the workspace and gives it a default currency, plus two settings: the workspace default currency (chosen once, changeable later, never converting existing money) and the user's locale, English (United States) or Portuguese (Brazil), which sets the language and the number and date format.

## 2. Who it is for

- **Primary persona:** a new user signing in for the first time, who will manage their own finances in their own workspace (in v0 one person has one workspace and is its only member).
- **Secondary persona:** the engineers and agents who build wallets, transactions, budgets and reports. They need one trusted place to read the workspace's default currency.
- **Context of use:** the first sign-in, on a phone or a desktop (mobile first); later, when the owner edits workspace settings, and when the owner edits workspace settings, and every time a feature totals amounts or creates a wallet.

## 3. Goal and success metrics

| Goal | Metric | Target |
|---|---|---|
| New users finish onboarding in the same visit | % of new users that end onboarding with a workspace within 1 hour of first sign-in | >= 90% in the first 30 days after launch |
| New users end with real data | % of new users with at least one bank account within 24 hours of first sign-in (assumed) | >= 70% in the first 30 days after launch |
| Every workspace has a valid default currency | workspaces whose default currency is missing or not `BRL` or `USD` (automated checks) | 0, checked on every release |
| Changing the default never alters existing money | existing amounts whose value or currency changed after a default currency change (automated tests) | 0, checked on every release |
| Only people allowed to manage the workspace can change it | successful changes by a viewer or from another workspace (automated tests and audit) | 0, checked on every release |

## 4. Scope

### In scope
- First-run onboarding in the web app, mobile first, in three steps: (1) language and default currency, (2) first bank account (skippable) (assumed), (3) done, with a summary and next-step links.
- Users without a workspace are always sent to onboarding; users with one never see it again.
- Onboarding progress is kept for the session and resumes where the user stopped.
- The user's locale, `en-US` or `pt-BR`: chosen in step 1 (pre-selected from the browser language, assumed), changeable later by the user, applied to all text, amounts and dates in the app.
- Creating the workspace, with its default currency, when onboarding finishes.
- A default currency on every workspace. Allowed values: `BRL` and `USD`.
- Choosing it when the workspace is created; `BRL` when none is given.
- Changing it later, by the workspace owner or an admin.
- Reading it from the current context, so features and screens can use it.
- Existing workspaces get `BRL`.
- The MCP surface: an LLM client can read the default currency and, as owner or admin, change it.

### Out of scope
- The Settings screen (Workspace and Appearance tabs); the currency change is delivered as behavior here, the screen has its own design.
- Naming the workspace, invites and workspace switching (one person, one workspace).
- Creating cards, investments or transactions during onboarding; only the first bank account.
- Converting or rewriting existing amounts, and exchange rates.
- Currencies other than `BRL` and `USD`.
- Locales other than `en-US` and `pt-BR`, and translating user-written content (wallet names, notes).
- Locale in emails and agent reports, and in MCP tool output (assumed: decided in their own specs).
- Per-wallet or per-transaction currency rules; they belong to the wallets and transactions specs.
- Members, invites and role assignment (SPEC-001).

## 5. User stories

| ID | As a… | I want… | So that… |
|---|---|---|---|
| US-0 | new user | to be guided through a short first-run onboarding | I get a usable workspace and know what to do next |
| US-6 | new user | to add my first bank account during onboarding, or skip it | I start with real data without being forced |
| US-7 | user | to use the app in English (United States) or Portuguese (Brazil) | text, amounts and dates read naturally to me |
| US-8 | user | to change my language and format later | I am not locked into my first choice |
| US-1 | new user | to pick a default currency when my workspace is created, or get `BRL` if I do not pick | totals and new wallets start in the right currency |
| US-2 | workspace owner or admin | to change the default currency later | the workspace follows my needs without losing history |
| US-3 | workspace viewer | to read the default currency but not change it | I see correct totals and cannot alter settings |
| US-4 | feature builder | the default currency in the current context | I never guess it or trust a value from input |
| US-5 | LLM client (MCP) | to read the default currency and, as owner or admin, change it | assistants report and create money in the right currency |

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
Given a user who completes the currency step and the account step (or skips it)
When they finish on the done step
Then their workspace is created with the chosen currency, they are its owner, and they land on the dashboard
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
When they enter a name, an institution and an opening balance and choose "Only me" or "Family"
Then the account is created in the new workspace in the default currency with that opening balance when onboarding finishes
```

```gherkin
# AC-24 (US-6)
Given a user at step 2
When they choose "Skip for now"
Then no account is created and the done step says the account was skipped
```

```gherkin
# AC-25 (US-6)
Given a user at step 2 with an empty name or an invalid balance
When they continue
Then they stay on step 2 with an error on the field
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
When they create a workspace with a currency that is not "BRL" or "USD"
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
When they change the default currency to a value that is not "BRL" or "USD"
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
# AC-14 (US-5)
Given an LLM client signed in through OAuth as a member of a workspace
When it asks for the workspace's default currency
Then it gets the same value the web app shows
```

```gherkin
# AC-15 (US-5)
Given an LLM client signed in as an owner or admin
When it changes the default currency to "USD"
Then the default currency is "USD", with the same rules as AC-5 to AC-8
```

```gherkin
# AC-16 (US-5)
Given an LLM client signed in as a viewer
When it tries to change the default currency
Then the tool returns a forbidden error and nothing changes
```

```gherkin
# AC-26 (US-7)
Given a new user whose browser language is Portuguese (Brazil)
When onboarding step 1 opens
Then "Português (Brasil)" is pre-selected and the step is shown in Portuguese
```

```gherkin
# AC-27 (US-7)
Given a new user whose browser language is neither English nor Portuguese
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

- **BR-1:** every workspace has exactly one default currency, always `BRL` or `USD`. A workspace never has none.
- **BR-2:** the default is `BRL` when none is chosen at creation and for workspaces that existed before this feature.
- **BR-3:** the default currency is a workspace setting, not a unit of money. Every stored amount keeps its own currency code, in integer minor units, and is never converted or rewritten when the default changes.
- **BR-4:** changing the default affects only what happens afterwards: totals shown in that currency and wallets created from then on. Whether a total mixes currencies is decided by the features that compute totals, not here.
- **BR-5:** only the owner and admins can change the default currency; a viewer can only read it.
- **BR-6:** the workspace to read or change always comes from the session, never from input.
- **BR-7:** the supported currencies are defined in one place and every layer (validation and storage) agrees with it.
- **BR-8:** a currency change is recorded as a workspace event without personal data (for the observability section of the ADR).
- **BR-9:** the workspace and its default currency are created together, in one go, when the user finishes onboarding; abandoning onboarding creates nothing.
- **BR-10:** a user has one workspace in v0, so onboarding runs at most once per user.
- **BR-11:** the first account uses the default currency chosen in the same onboarding, and its opening balance is stored as an exact amount in minor units.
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
| Two changes at the same time | last write wins; the result is always `BRL` or `USD` |
| Workspace creation retried with a different currency | the first result stays (AC-4) |
| Workspace has wallets in other currencies than the new default | nothing is converted (AC-7) |
| Existing workspace before this feature | `BRL` (BR-2) |
| MCP client user has no workspace | tool error asking them to finish onboarding in the app (SPEC-001) |
| User refreshes mid-way | resumes at the step they were on (AC-19) |
| Double click on Finish | one workspace, one account (AC-4, AC-20) |
| User opens onboarding with a workspace already | sent to the dashboard (AC-18) |
| Opening balance is zero or negative | zero allowed; negative allowed only if the wallets spec allows it (assumed: rejected in onboarding) |
| Account name or institution blank | validation error on the step (AC-25) |
| Unsupported locale from the browser or input | falls back to `en-US` when pre-selecting (AC-27); rejected when saved (AC-32) |
| User has no saved locale yet (existing user) | `en-US` until they choose (assumed) |
| Stored value somehow outside the supported list | blocked by storage rules, so it cannot exist (BR-7) |

## 9. Experience

Mobile first: designed for a 360px phone, then wider screens. The detailed design is written afterwards with `/write-design SPEC-002`, starting from the v0 prototype and handoff (`docs/designs/v0-app-shell/handoff.md`, 3.2). Steps: currency, first account (skippable), done with next-step links (add a card, track a bill, set a budget). Back and Continue on each step; Skip on step 2.

### Flow diagram

```mermaid
flowchart TD
  A([First sign-in, no workspace]) --> B[Step 1: choose currency]
  B --> C[Step 2: first account]
  C -- Skip --> D[Step 3: done]
  C -- Continue --> D
  D --> E{Finish}
  E -- error --> D
  E -- ok --> F[Workspace created with currency, optional account]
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
  FirstAccount --> Done: Continue or Skip
  Done --> FirstAccount: Back
  Done --> HasWorkspace: Finish
  HasWorkspace --> [*]
```

## 10. Affected surfaces

- [x] Web app (dashboard / screens): the onboarding flow (AC-17 to AC-30); the Settings currency field has its own design and calls AC-5 to AC-10 and AC-31 to AC-33
- [x] MCP server (tools for LLMs): read the default currency; owner and admin can change it (AC-14 to AC-16); the ADR decides whether to extend an existing workspace tool or add one
- [ ] Emails (Resend)
- [ ] Scheduled jobs / events (Inngest)
- [ ] Agent-generated reports

## 11. Privacy, security and data

- **Data:** the user's locale (a preference, not sensitive), one setting per workspace (`BRL` or `USD`, not personal data) and, during onboarding, the user's first account name, institution and opening balance (financial data, visible only to the workspace).
- **Access:** members read it; owner and admin change it; a viewer cannot; nobody outside the workspace can read or change it.
- **Third parties:** none. LLM clients see it only through MCP as the signed-in member.
- **Retention:** it lives and is deleted with the workspace.
- **Tampering:** values and workspace ids from input are never trusted (BR-6, BR-7).

## 12. Dependencies and risks

- **Depends on:** SPEC-001 (workspaces, context, roles; ADR-0001 owns workspace creation). If ADR-0001 is not implemented yet, this lands right after its data-model phase.
- **Also depends on:** the wallets spec (not written yet) for creating the first account (step 2). Until it exists, the ADR delivers steps 1 and 3 first and step 2 in a later phase.
- **Used by (later):** wallets, transactions, budgets, reports.
- **Risks:** the setting can be read as "convert my money", so the UI must say that existing amounts keep their currency (UI copy, in the design). Features that total mixed currencies must decide their own rule.

## 13. Open questions

- [ ] Confirm that step 2 (first account) belongs in v0 onboarding, and that a negative opening balance is rejected (both assumed from the v0 prototype).
- [ ] Confirm `en-US` as the locale for users with no saved choice, and that emails and reports follow the user's locale later (both assumed).
- [ ] MCP write access to the currency (AC-15) is assumed; confirm it, and whether it needs an explicit user confirmation.

Notes for the ADR (not product decisions):
- Column as `text` with a check or a Postgres enum; one `SUPPORTED_CURRENCIES` constant and Zod schema shared with a test proving it matches storage.
- Onboarding session persistence and the finish action creating workspace plus first account atomically.
- Locale stored per user (never read from `user_metadata` for permissions), with message catalogs and a check that both languages have every key; formatting through `Intl` with the user's locale.
- Extend `create_workspace` with an optional currency, and add a settings update service and Server Action with a role check and RLS.
- Expose the currency in the context; decide the MCP tool shape and update `docs/mcp/TOOLS.md`.
- Audit plan: currency tampering, viewer updates, cross-workspace updates. Observability: an event on change, no personal data.
- pgTAP for storage rules and policies, unit tests for the schema, integration tests for the actions.

## 14. `Ready for ADR` checklist

- [x] Problem, persona and metric defined
- [x] Every story has at least one acceptance criterion
- [x] Edge cases listed
- [x] Flow diagram added where it helps (and a state diagram for every status defined; this spec defines no statuses)
- [x] Privacy section filled in
- [x] No blocking open questions
