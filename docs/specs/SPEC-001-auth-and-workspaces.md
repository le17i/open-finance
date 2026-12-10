# SPEC-001 · Authentication and workspaces

| Field | Value |
|---|---|
| Status | Ready for ADR |
| Owner | @le17i |
| Linear | n/a |
| ADR | <filled in once the ADR exists: `docs/adr/NNNN-<slug>.md`> |
| Area | Platform |
| Priority | P0 |
| Last updated | 2026-12-10 |

---

## 1. Problem

Every Open Finance feature needs to know who the user is, which workspace they act in and what they are allowed to do. Without one shared base, each feature would invent its own tenancy and permission checks, and a mistake in any of them could expose one person's financial data to another. This spec defines that base, backend only.

## 2. Who it is for

- **Primary persona:** a person who manages their own finances alone, in a workspace that only they use.
- **Secondary persona:** the engineers and agents that build the next features. They need a single, trusted way to get the current user, workspace and role.
- **Later (not in this spec):** a couple or family sharing a workspace, and a third person such as an accountant with read access.
- **Context of use:** the first time someone signs in, and on every request after that, from the web app or from an LLM client through MCP.

## 3. Goal and success metrics

| Goal | Metric | Target |
|---|---|---|
| New users start with a usable workspace and no extra steps | % of Google sign-ins that end in a usable workspace with 0 extra steps | >= 95% in the first 30 days after launch |
| One workspace never exposes data to another | cases of a user reading another workspace's data (automated tests and audit) | 0, checked on every release |

## 4. Scope

### In scope
- Sign up and sign in with Google, through Supabase Auth.
- Sign-up creates the user's workspace and makes them its `owner`.
- Sign out.
- Every request resolves to a user, a workspace and a role, taken from the session.
- Roles `owner`, `admin` and `viewer` and one place where permissions are checked. Only `owner` is assigned for now.
- MCP requests authenticate as the same user, workspace and role.

### Out of scope
- Inviting people and managing members. A workspace has exactly one member for now.
- Switching between workspaces. A user has one workspace.
- Other sign-in methods (email and password, magic link, other providers).
- Editing the profile or the workspace name.
- Deleting an account or a workspace and its data.
- Ownership transfer and billing.
- Any web screen (backend only).

## 5. User stories

| ID | As a… | I want… | So that… |
|---|---|---|---|
| US-1 | new user | to sign up with Google | I get a workspace where I am the owner |
| US-2 | returning user | to sign in with Google | I land in my workspace |
| US-3 | user | to sign out | my session ends |
| US-4 | feature builder | the user, workspace and role on every request | I never trust ids from input |
| US-5 | LLM client (MCP) | to authenticate as the user | tools act only in the user's workspace |

## 6. Acceptance criteria

```gherkin
# AC-1 (US-1)
Given a Google account that has no user yet
When it completes sign-in
Then a user and a workspace exist, and the user is the workspace's owner
And either all of them are created or none are
```

```gherkin
# AC-2 (US-1)
Given a new sign-up
Then the workspace gets a default name derived from the user's name in Supabase Auth
And the user's name and email are read from Supabase Auth, not copied into a profile record
```

```gherkin
# AC-3 (US-1)
Given a sign-up that failed halfway
When the user tries again
Then they end up with exactly one user and one workspace
```

```gherkin
# AC-4 (US-1)
Given the same new Google account signing in from two tabs at once
When both sign-ins finish
Then exactly one workspace exists for that user
```

```gherkin
# AC-5 (US-2)
Given an existing user
When they sign in with Google
Then they get a session in their workspace
And no second user or workspace is created
```

```gherkin
# AC-6 (US-2)
Given a user that exists but has no workspace
When they sign in
Then their workspace is created
And requests made before that are rejected
```

```gherkin
# AC-7 (US-2)
Given a user who cancels at the Google consent screen
When they return to the app
Then they are unauthenticated and nothing was created
```

```gherkin
# AC-8 (US-2)
Given Google or Supabase Auth is unavailable
When a user tries to sign in
Then they get a clear error and no partial records are created
```

```gherkin
# AC-9 (US-3)
Given a signed-in user
When they sign out
Then the session is invalid
And later requests with it are rejected as unauthenticated
```

```gherkin
# AC-10 (US-4)
Given a valid session
When a request reaches a service
Then the service receives the user, workspace and role
And they come from the session, never from request input
```

```gherkin
# AC-11 (US-4)
Given a request with no valid session, an expired one or a tampered one
Then it is rejected as unauthenticated before any feature code runs
And no data is returned
```

```gherkin
# AC-12 (US-4)
Given a user with no membership in any workspace
When they make a request
Then it is rejected before any feature code runs
```

```gherkin
# AC-13 (US-4)
Given a member whose role lacks a permission
When the permission check runs
Then the action is refused with a "forbidden" error
And that error is distinct from "unauthenticated"
```

```gherkin
# AC-14 (US-4)
Given two users in different workspaces
When either asks for any data, including by passing the other's workspace id
Then they never see the other's data
```

```gherkin
# AC-15 (US-4)
Given a user whose Google email changed
When they sign in
Then they keep the same user and the same workspace
```

```gherkin
# AC-16 (US-5)
Given an MCP request with valid credentials
Then it runs with the same user, workspace and role as the web app
```

```gherkin
# AC-17 (US-5)
Given an MCP request with missing or invalid credentials
Then it is rejected as unauthenticated and no tool runs
```

```gherkin
# AC-18 (US-5)
Given an MCP request whose role lacks a permission
Then it is refused with a "forbidden" error, distinct from "unauthenticated"
```

## 7. Business rules

- **BR-1:** A workspace always has at least one `owner`. For now it has exactly one member.
- **BR-2:** A user's identity is their Supabase Auth user id. The email is not a key, and there is no separate profile or credential record.
- **BR-3:** A user belongs to a workspace only through a membership that holds their role. The model allows many memberships per user and per workspace, but only one is created for now.
- **BR-4:** Role permissions are defined in one place. `owner` can do everything. `admin` and `viewer` follow `docs/DOMAIN.md`.
- **BR-5:** The workspace and role are re-checked on every request, so a change to a membership takes effect immediately.
- **BR-6:** Session lifetime follows the Supabase default.
- **BR-7:** Data from the user's Google profile that is editable by the user (`user_metadata`) is for display only and never used for permissions.
- **BR-8:** Glossary: "user" is the person; "workspace" is the tenant; "member" is a user inside a workspace; "role" is what a member can do.

## 8. Edge cases and errors

| Situation | Expected behavior |
|---|---|
| Sign-up fails after the Google step | nothing is kept; the user can retry (AC-3) |
| User cancels at the Google consent screen | back to the app, unauthenticated, nothing created (AC-7) |
| Two sign-ins at once for a new user | one workspace (AC-4) |
| User exists with no workspace | the next sign-in creates it (AC-6) |
| Google email changes | same user and workspace (AC-15) |
| Expired or tampered session | rejected as unauthenticated (AC-11) |
| Request passes another workspace's id | the workspace always comes from the session (AC-14) |
| Role lacks a permission | "forbidden", distinct from "unauthenticated" (AC-13, AC-18) |
| New workspace with no data | valid empty state |
| Google or Supabase Auth is down | clear error, no partial records (AC-8) |

## 10. Affected surfaces

- [ ] Web app (dashboard / screens): no screens in this spec; the backend serves the web app's Server Actions and routes
- [x] MCP server (tools for LLMs): authentication and the same context (AC-16 to AC-18). No new tools; the ADR decides whether a "who am I" tool is worth adding
- [ ] Emails (Resend)
- [ ] Scheduled jobs / events (Inngest)
- [ ] Agent-generated reports

## 11. Privacy, security and data

- **Data:** the user's name and email are held by Supabase Auth and read from there. This feature owns only the workspace and the membership (user id, workspace id, role).
- **Access:** a user sees only their own workspace. Roles are checked in the backend, never trusted from input or from `user_metadata`.
- **Third parties:** Google (sign-in) and Supabase (authentication and database). Nothing is sent to LLM providers or email services by this feature.
- **Secrets:** no secrets in the repository. Keys stay local in untracked env files; deploy secrets live in GitHub Actions secrets.
- **Retention / deletion:** deleting an account or workspace is out of scope (see open questions).

## 12. Dependencies and risks

- **Depends on:** nothing. Every other feature depends on this one.
- **Risks:**
  - A mistake in workspace scoping exposes data across users. Mitigation: metric B, isolation tests and an audit.
  - Partial sign-up leaves a user without a workspace. Mitigation: AC-1, AC-3, AC-6.
  - Dependence on Google and Supabase availability (AC-8).

## 13. Open questions

- [ ] Account and workspace deletion is out of scope now, but privacy law (for example LGPD) may require it before a public launch. When should it be specified?
- [ ] Session lifetime is the Supabase default (BR-6). Revisit if a stricter policy is needed.
- [ ] A viewer reads family data and manages only their own individual data (`docs/DOMAIN.md`). It is not testable until a second member exists; confirm it when the invitations spec is written.

Notes for the ADR (not product decisions):
- Where workspace creation runs: on first sign-in or in a database trigger on new Supabase users.
- Local Supabase through the Supabase CLI; migrations and deploys through GitHub Actions; no automatic repo integrations.

## 14. `Ready for ADR` checklist

- [x] Problem, persona and metric defined
- [x] Every story has at least one acceptance criterion
- [x] Edge cases listed
- [x] Privacy section filled in
- [x] No blocking open questions (the three in section 13 are non-blocking and were reviewed)
