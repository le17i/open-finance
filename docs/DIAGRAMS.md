# Diagrams · Open Finance

We draw diagrams as [Mermaid](https://mermaid.js.org) code blocks inside Markdown. GitHub renders them in READMEs, docs, PR descriptions and comments, and they diff like text, so they stay reviewable and never go stale in a screenshot.

````markdown
```mermaid
flowchart LR
  A --> B
```
````

## Where to use them

| Document | Diagram | Owner |
|---|---|---|
| Spec (`docs/specs/`) | User journey or business flow, and the lifecycle of any status the spec defines | `/write-spec` skill |
| Design (`docs/designs/`) | Navigation and screen flows, and UI states of screens and forms | `/write-design` skill |
| ADR (`docs/adr/`) | Sequence of the main flows, ER diagram of the data model, state machine for new statuses, flowchart for jobs and decisions | `staff` (with `backend`, `mcp`, `frontend`) |
| Feature README | Context and structure of what exists today, key flows, data model | whoever changes the feature |
| Pull request | What this change touches, or a before/after of a flow | PR author |
| Root README, `docs/*.md` | Architecture and process overviews | whoever changes them |

A diagram is a tool, not a ritual. Add one when it explains something faster than prose; write "None" or remove the placeholder when it would only repeat the text.

## Which diagram for which question

| Question | Diagram | Syntax |
|---|---|---|
| What are the steps and decisions of a process, job or user journey? | Flowchart | `flowchart TD` / `flowchart LR` |
| Who calls whom, in what order (UI, Server Action, service, DB, Inngest, Resend, MCP)? | Sequence | `sequenceDiagram` |
| Which tables exist and how do they relate? | ER | `erDiagram` |
| Which states can a thing be in (bill, statement, invoice, member) and what moves it? | State | `stateDiagram-v2` |
| How do features depend on each other? | Flowchart, one node per feature, edges point to the lower feature | `flowchart BT` |

Do not use other types (pie, gantt, git graph, ...) unless there is a clear reason.

## Examples

Flow, with a decision:

```mermaid
flowchart TD
  start([Daily 09:00 job]) --> due{Bill due in 3 days?}
  due -- yes --> mail[Send reminder email]
  due -- no --> skip([Nothing to do])
```

Sequence:

```mermaid
sequenceDiagram
  participant U as User
  participant A as Server Action
  participant S as service.ts
  participant DB as Postgres (RLS)
  U->>A: submit form
  A->>A: validate with Zod
  A->>S: createBill(ctx, input)
  S->>DB: insert (withUserDb)
  DB-->>S: row
  S-->>A: Result ok
  A-->>U: redirect
```

Data model (money is `bigint` minor units + `currency`):

```mermaid
erDiagram
  WORKSPACE ||--o{ WALLET : has
  WALLET ||--o{ TRANSACTION : holds
  TRANSACTION {
    uuid id PK
    uuid workspace_id FK
    uuid wallet_id FK
    bigint amount_minor
    text currency
    date due_date "nullable"
  }
```

Lifecycle:

```mermaid
stateDiagram-v2
  [*] --> open
  open --> paid: payment recorded
  open --> overdue: due date passed
  overdue --> paid: payment recorded
  paid --> [*]
```

## Rules

1. **Plain `mermaid` fenced blocks only.** No images exported from other tools, no HTML.
2. **Small and focused.** One question per diagram, roughly 15 nodes at most. Split a big one.
3. **Use the project's words.** Names match the code and `docs/DOMAIN.md` (`workspace`, `wallet`, `transaction`).
4. **Label edges** that are not obvious, and decisions with `yes` / `no`.
5. **No private or sensitive data.** The repository is public: no real names, emails, amounts or ids. Use fictional examples.
6. **Keep it true.** Update the diagram in the same PR that changes the behavior. A wrong diagram is worse than none.
7. **Check that it renders.** Preview the Markdown on GitHub (or in an editor with Mermaid support) before pushing. A block that fails to parse shows an error instead of the diagram.
8. Prettier does not format Markdown here (`*.md` is ignored), so write the diagrams by hand and keep them readable.
