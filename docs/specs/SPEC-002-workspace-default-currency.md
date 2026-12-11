# SPEC-002 · Workspace default currency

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

Totals, balances and new wallets need to know which currency to use. Today a workspace has no currency, so every feature that shows or creates money would have to guess or ask again. This spec gives each workspace one default currency, chosen once and changeable later, so every feature starts from the same answer. It is backend only: the onboarding and Settings screens are designed and built separately and call what this spec delivers.

## 2. Who it is for

- **Primary persona:** a person managing their own finances in their own workspace (in v0 one person has one workspace and is its only member).
- **Secondary persona:** the engineers and agents who build wallets, transactions, budgets and reports. They need one trusted place to read the workspace's default currency.
- **Context of use:** when the workspace is created during onboarding, when the owner edits workspace settings, and every time a feature totals amounts or creates a wallet.

## 3. Goal and success metrics

| Goal | Metric | Target |
|---|---|---|
| Every workspace has a valid default currency | workspaces whose default currency is missing or not `BRL` or `USD` (automated checks) | 0, checked on every release |
| Changing the default never alters existing money | existing amounts whose value or currency changed after a default currency change (automated tests) | 0, checked on every release |
| Only people allowed to manage the workspace can change it | successful changes by a viewer or from another workspace (automated tests and audit) | 0, checked on every release |

## 4. Scope

### In scope
- A default currency on every workspace. Allowed values: `BRL` and `USD`.
- Choosing it when the workspace is created; `BRL` when none is given.
- Changing it later, by the workspace owner or an admin.
- Reading it from the current context, so features and screens can use it.
- Existing workspaces get `BRL`.
- The MCP surface: an LLM client can read the default currency and, as owner or admin, change it.

### Out of scope
- Any screen (onboarding currency step, Settings, Workspace tab); they have their own design.
- Converting or rewriting existing amounts, and exchange rates.
- Currencies other than `BRL` and `USD`.
- Locale, language and number or date format: a per-user UI preference, handled elsewhere.
- Per-wallet or per-transaction currency rules; they belong to the wallets and transactions specs.
- Members, invites and role assignment (SPEC-001).

## 5. User stories

| ID | As a… | I want… | So that… |
|---|---|---|---|
| US-1 | new user | to pick a default currency when my workspace is created, or get `BRL` if I do not pick | totals and new wallets start in the right currency |
| US-2 | workspace owner or admin | to change the default currency later | the workspace follows my needs without losing history |
| US-3 | workspace viewer | to read the default currency but not change it | I see correct totals and cannot alter settings |
| US-4 | feature builder | the default currency in the current context | I never guess it or trust a value from input |
| US-5 | LLM client (MCP) | to read the default currency and, as owner or admin, change it | assistants report and create money in the right currency |

## 6. Acceptance criteria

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

## 7. Business rules

- **BR-1:** every workspace has exactly one default currency, always `BRL` or `USD`. A workspace never has none.
- **BR-2:** the default is `BRL` when none is chosen at creation and for workspaces that existed before this feature.
- **BR-3:** the default currency is a workspace setting, not a unit of money. Every stored amount keeps its own currency code, in integer minor units, and is never converted or rewritten when the default changes.
- **BR-4:** changing the default affects only what happens afterwards: totals shown in that currency and wallets created from then on. Whether a total mixes currencies is decided by the features that compute totals, not here.
- **BR-5:** only the owner and admins can change the default currency; a viewer can only read it.
- **BR-6:** the workspace to read or change always comes from the session, never from input.
- **BR-7:** the supported currencies are defined in one place and every layer (validation and storage) agrees with it.
- **BR-8:** a currency change is recorded as a workspace event without personal data (for the observability section of the ADR).
- **Term:** "default currency" means the workspace setting; "locale" (language and format) is a separate per-user preference.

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
| Stored value somehow outside the supported list | blocked by storage rules, so it cannot exist (BR-7) |

## 9. Experience

No screens here. The onboarding currency step and the Settings, Workspace tab (`docs/designs/v0-app-shell/handoff.md`, 3.2 and 3.9) call this behavior.

### Flow diagram

```mermaid
flowchart TD
  A([Workspace creation]) --> B{Currency given?}
  B -- no --> C[Default currency BRL]
  B -- yes --> D{BRL or USD?}
  D -- no --> E[Rejected, nothing created]
  D -- yes --> F[Default currency as chosen]
  C --> G([Workspace ready])
  F --> G
  G --> H[Owner or admin changes currency]
  H --> I{Role allows and value valid?}
  I -- no --> J[Rejected, nothing changes]
  I -- yes --> K[New default; existing amounts untouched]
```

## 10. Affected surfaces

- [ ] Web app (dashboard / screens): no screens built here; the onboarding and Settings screens call this
- [x] MCP server (tools for LLMs): read the default currency; owner and admin can change it (AC-14 to AC-16); the ADR decides whether to extend an existing workspace tool or add one
- [ ] Emails (Resend)
- [ ] Scheduled jobs / events (Inngest)
- [ ] Agent-generated reports

## 11. Privacy, security and data

- **Data:** one setting per workspace (`BRL` or `USD`). It is not personal data.
- **Access:** members read it; owner and admin change it; a viewer cannot; nobody outside the workspace can read or change it.
- **Third parties:** none. LLM clients see it only through MCP as the signed-in member.
- **Retention:** it lives and is deleted with the workspace.
- **Tampering:** values and workspace ids from input are never trusted (BR-6, BR-7).

## 12. Dependencies and risks

- **Depends on:** SPEC-001 (workspaces, context, roles; ADR-0001 owns workspace creation). If ADR-0001 is not implemented yet, this lands right after its data-model phase.
- **Used by (later):** wallets, transactions, budgets, reports.
- **Risks:** the setting can be read as "convert my money", so the UI must say that existing amounts keep their currency (UI copy, in the design). Features that total mixed currencies must decide their own rule.

## 13. Open questions

- [ ] MCP write access to the currency (AC-15) is assumed; confirm it, and whether it needs an explicit user confirmation.

Notes for the ADR (not product decisions):
- Column as `text` with a check or a Postgres enum; one `SUPPORTED_CURRENCIES` constant and Zod schema shared with a test proving it matches storage.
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
