@AGENTS.md

# Open Finance · agent instructions

Open-source personal finance SaaS. Stack: Next.js (App Router), Supabase (Postgres, Auth, RLS), Drizzle, Zod, shadcn/ui + Tailwind, Resend (React Email), Inngest, MCP server.

## Language
- **The project language is English.** Code, identifiers, comments, docs, specs, ADRs, READMEs, commit messages, PR titles/descriptions and Linear issues are all written in English.

## Rules
- Follow `docs/WORKFLOW.md`. The `staff` agent drives each feature: spec → Draft ADR (plan, TDD, phases with to-dos) → human approval → per phase: qa red tests → backend → frontend → ADR fully implemented → project checks → reviewer + security audit → PR.
- **Always TDD.** No production code without a failing test first. Never skip, delete or weaken tests to make them pass.
- No new feature without an `Accepted` ADR in `docs/adr/`. Accepted ADRs are never edited; write a new one that supersedes it.
- Every folder in `src/features/*` has a `README.md` (template in `docs/templates/FEATURE_README.md`), updated in the same PR.
- Money in minor units (integer cents) + currency code. Never `float`.
- All external input validated with Zod. All user data protected by RLS and filtered by the session user.

## Agents
| Agent | Role |
|---|---|
| `staff` | leads the feature: writes the Draft ADR, coordinates the specialists, runs checks, opens the PR |
| `qa` | TDD plan review, red tests per phase and per audit finding, coverage checklist |
| `backend` | data layer, RLS, authentication and authorization, Server Actions, Inngest, Resend, MCP |
| `frontend` | UI, UX, forms, accessibility |
| `reviewer` | code review of the full diff (correctness, ADR conformance, conventions) |
| `security` | threat model in the ADR, security audit of the full diff |
| `pentest` | on demand only: penetration tests on localhost/previews, never production |

## Skills
- `/write-spec <idea>`: interviews the user and writes a product spec in `docs/specs/` from the template.

## Commands
```bash
pnpm dev | pnpm test | pnpm test:db | pnpm e2e | pnpm lint | pnpm typecheck
```
