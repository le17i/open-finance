# Open Finance

Open-source personal finance SaaS: dashboard, bank accounts and credit cards, bills, budgets and goals, AI-generated reports, email reports and payment reminders, and an MCP server to manage everything from an LLM.

Stack: Next.js (App Router), Supabase (Postgres, Auth, RLS), Drizzle, Zod, shadcn/ui + Tailwind, Resend (React Email), Inngest.

## Development process

Work is driven by specs and agents. Start with these:

- [`CLAUDE.md`](CLAUDE.md): rules for every agent (English only, TDD, ADR before code).
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): folder layout, modules and their graph, data access, naming, and the tools that enforce them.
- [`docs/CONVENTIONS.md`](docs/CONVENTIONS.md): coding good practices (TypeScript, errors, validation, Next.js, money, security, tests).
- [`docs/DOMAIN.md`](docs/DOMAIN.md): workspaces, individual/family scope, wallets, transactions and money rules.
- [`docs/WORKFLOW.md`](docs/WORKFLOW.md): the spec → ADR → TDD → reviews loop, gates and linters.
- [`docs/specs/_TEMPLATE.md`](docs/specs/_TEMPLATE.md): product spec template. Use `/write-spec <idea>` in Claude Code to draft one.
- [`docs/adr/_TEMPLATE.md`](docs/adr/_TEMPLATE.md): ADR template.
- [`docs/templates/MODULE_README.md`](docs/templates/MODULE_README.md): README for each module folder.
- [`docs/COMMITS.md`](docs/COMMITS.md): gitmoji commit convention, commitlint and semantic-release.
- [`docs/PULL_REQUESTS.md`](docs/PULL_REQUESTS.md) + [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md): PR body and merge rules.
- [`.claude/agents/`](.claude/agents): `staff` (feature lead) plus `qa`, `backend`, `mcp`, `frontend`, `observability` and `auditor` (review, security, pentest) subagents.
- [`docs/mcp/TOOLS.md`](docs/mcp/TOOLS.md): catalog of MCP tools, used to decide new vs extended tools.

## Getting started

```bash
pnpm install
pnpm dev
```

## UI components

Add shadcn/ui components with:

```bash
npx shadcn@latest add button
```

They are placed in `src/components/ui` and imported as:

```tsx
import { Button } from "@/components/ui/button";
```
