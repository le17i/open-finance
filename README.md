<div align="center">

# 💸 Open Finance

**Open-source personal finance SaaS, built by humans and AI agents, spec first.**

[![Next.js](https://img.shields.io/badge/Next.js-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white)](https://supabase.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![gitmoji](https://img.shields.io/badge/gitmoji-%20😜%20😍-FFDD67.svg)](https://gitmoji.dev)
[![semantic-release](https://img.shields.io/badge/semantic--release-gitmoji-e10079?logo=semantic-release)](https://github.com/semantic-release/semantic-release)

🚧 _Early stage: the development process is in place, features are coming spec by spec._

</div>

---

## ✨ Features

| | Feature | What it does |
|---|---|---|
| 📊 | **Dashboard** | Balances, cash flow and upcoming bills at a glance |
| 🏦 | **Accounts & credit cards** | Bank accounts, cards, statements and transactions |
| 🧾 | **Bills** | Bills to pay, due dates and payment tracking |
| 🎯 | **Budgets & goals** | Monthly budgets per category and savings goals |
| 🤖 | **AI reports** | Agent-generated reports about your finances |
| 📬 | **Emails** | Report digests and payment reminders |
| 🔌 | **MCP server** | Manage everything from your favorite LLM |

## 🧱 Tech stack

| Layer | Tools |
|---|---|
| ⚛️ App | Next.js (App Router), React Server Components |
| 🗄️ Data | Supabase (Postgres, Auth, RLS), Drizzle ORM |
| ✅ Validation | Zod |
| 🎨 UI | shadcn/ui + Tailwind CSS |
| ✉️ Email | Resend + React Email |
| ⏱️ Background jobs | Inngest |
| 🔌 LLM access | MCP server (`@modelcontextprotocol/sdk`) |

## 🚀 Getting started

```bash
pnpm install   # also installs the git hooks (husky)
pnpm dev       # http://localhost:3000
pnpm check     # lint, import graph, types, formatting, feature and architecture checks
```

Add shadcn/ui components with `npx shadcn@latest add button`. They land in `src/components/ui`:

```tsx
import { Button } from "@/components/ui/button";
```

## 🔁 How we build

Every feature goes through the same loop, led by the `staff` agent:

```
📝 Spec ─► 🏛️ ADR ─► 👍 human approval ─► 🔴 red tests ─► 🟢 implementation ─► 🔍 audit ─► 🚢 PR ─► ✅ merge
```

- 🧪 **Always TDD.** No production code without a failing test first.
- 🏛️ **ADR before code.** Nothing is built without an `Accepted` ADR.
- 🔒 **Secure by default.** Zod on every input, RLS on every table.
- 💰 **Money in cents.** Integer minor units + currency code, never floats.
- 🇬🇧 **English only** for code, docs, commits and PRs.
- 🧜 **Diagrams as Mermaid** in specs, ADRs, READMEs and PRs. See [`docs/DIAGRAMS.md`](docs/DIAGRAMS.md).

### 🤖 Agents

| Agent | Role |
|---|---|
| 🧑‍✈️ `staff` | Feature lead: writes the ADR, plans phases, delegates and verifies |
| 🧪 `qa` | Red tests from the ADR, AC → test coverage |
| ⚙️ `backend` | Schema, migrations, RLS, Server Actions, Inngest, Resend |
| 🔌 `mcp` | MCP tools for LLMs |
| 🎨 `frontend` | UI, UX, forms and accessibility |
| 📈 `observability` | Logs, traces, metrics, alerts and dashboards |
| 🛡️ `auditor` | Code review, security review and pentest in one pass |

## 📚 Docs

| | Doc | About |
|---|---|---|
| 📜 | [`CLAUDE.md`](CLAUDE.md) | Rules every agent follows |
| 🧱 | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Folder layout, features and their graph, data access, naming, and the tools that enforce them |
| ✍️ | [`docs/CONVENTIONS.md`](docs/CONVENTIONS.md) | Coding good practices: TypeScript, errors, validation, Next.js, money, security, tests |
| 🏦 | [`docs/DOMAIN.md`](docs/DOMAIN.md) | Workspaces, individual/family scope, wallets, transactions and money rules |
| 🔁 | [`docs/WORKFLOW.md`](docs/WORKFLOW.md) | The full loop, gates and linters |
| 🎨 | [`docs/designs/_TEMPLATE.md`](docs/designs/_TEMPLATE.md) | Design handoff template (`/write-design <id>` builds the Claude Design prototype and the handoff, after the spec); v0 app shell in [`docs/designs/v0-app-shell/`](docs/designs/v0-app-shell/); system in [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md) |
| 📝 | [`docs/specs/_TEMPLATE.md`](docs/specs/_TEMPLATE.md) | Product spec template (draft one with `/write-spec <idea>`) |
| 🏛️ | [`docs/adr/_TEMPLATE.md`](docs/adr/_TEMPLATE.md) | ADR template |
| 📁 | [`docs/templates/FEATURE_README.md`](docs/templates/FEATURE_README.md) | README for each feature folder |
| 🔌 | [`docs/mcp/TOOLS.md`](docs/mcp/TOOLS.md) | Catalog of MCP tools |
| 💬 | [`docs/COMMITS.md`](docs/COMMITS.md) | Gitmoji commits, commitlint and semantic-release |
| 🔀 | [`docs/PULL_REQUESTS.md`](docs/PULL_REQUESTS.md) | PR template and merge rules |
| 🤖 | [`.claude/agents/`](.claude/agents) | Agent definitions |

## 💬 Commits & releases

Commits and PR titles follow `<gitmoji> <type>(<scope>): <subject>`, checked by commitlint:

```
✨ feat(accounts): add credit card statement closing
```

The gitmoji picks the next version: 💥 major · ✨ minor · 🐛 🚑️ 🔒️ ⚡️ patch. PRs are squash-merged and semantic-release tags the release. See [`docs/COMMITS.md`](docs/COMMITS.md).

## 🤝 Contributing

1. 📝 Start from a spec (`/write-spec <idea>`): it opens a draft PR with the spec, or writes it in Linear, see [`docs/SPEC_SOURCES.md`](docs/SPEC_SOURCES.md).
2. 🎨 For a feature with UI, add its design (`/write-design <id>`, manual).
3. 🏛️ Get the ADR accepted.
4. 🔴🟢 Red tests first, then make them green.
5. 🔀 Open a PR with the [template](.github/PULL_REQUEST_TEMPLATE.md) and a gitmoji title.

<div align="center">

Made with 💚 and a lot of 🤖

</div>
