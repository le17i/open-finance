# Coding conventions · Open Finance

Good practices for everyday code. Structure and import rules are in [`ARCHITECTURE.md`](ARCHITECTURE.md); business rules are in [`DOMAIN.md`](DOMAIN.md). Items marked **(lint)** fail `pnpm check`.

## TypeScript

- `strict` is on. No `any` **(lint)**: use `unknown` and narrow it, or derive the type from a Zod schema.
- Types come from schemas: `type CreateWallet = z.infer<typeof createWalletSchema>`. Don't declare the same shape twice.
- Use `import { type X }` for type-only imports **(lint)**.
- Prefer union literals (`"income" | "outcome"`) over `enum`.
- No non-null assertions (`!`) on data from outside the function. Check it, or let Zod guarantee it.
- Avoid default exports outside Next.js files that require them (`page.tsx`, `layout.tsx`, `route.ts`, …).

## Errors and results

- Services return `Result<T>`: `{ ok: true, data } | { ok: false, error: { code, message } }`.
- Expected failures (not found, forbidden, validation, business rule) are `Result` errors with a stable `code` (`wallet_not_found`). Callers branch on `code`, never on `message`.
- Unexpected failures (database down, bug) throw. Entry points catch them, log them, and return a generic error. Never send stack traces, SQL or ids of other users to the client or to an LLM.
- Don't catch and ignore. If you catch, handle it or rethrow with context.

## Validation

- Every external input goes through Zod before any logic: form data, Server Action arguments, route params, search params, MCP tool input, Inngest event data, webhook bodies, LLM output.
- The form and its Server Action use the **same** schema from the feature's `schemas.ts`.
- Validate environment variables once, in `src/server/env.ts`. Don't read `process.env` anywhere else.

## Next.js and React

- This is Next.js 16. Read the matching guide in `node_modules/next/dist/docs/` before using an API you have not used in this repo (see `AGENTS.md`).
- Server Components by default. Add `"use client"` only for interaction, state or browser APIs, as low in the tree as possible.
- Routes read data by calling a feature's services from `index.ts` and pass it down as props. Client Components never fetch data from the database directly.
- Mutations go through Server Actions (`"use server"` only in `actions.ts` **(lint)**). Use `useActionState` for pending state and errors.
- Every route segment that loads data has `loading.tsx` and `error.tsx`. Show empty states on purpose.
- Server-only files start with `import "server-only"` **(lint)**.
- Use shadcn components from `@/components/ui` before writing new ones. Style with Tailwind and theme tokens; no inline styles or loose CSS.

## Money and dates

- Money is `bigint` minor units + ISO 4217 currency. Never `number` floats, never math on formatted strings.
- Put money math in `rules.ts` or `src/lib/money.ts` and unit test it.
- Format only in the UI with `Intl.NumberFormat(locale, { style: "currency", currency })`. Numbers in tables are right-aligned with `tabular-nums`.
- Store timestamps as `timestamptz` (UTC). Store due dates and statement dates as `date` (no time). Compute "today" and month boundaries in the user's time zone.

## Security and privacy

- The caller's `userId`, `workspaceId` and role come from `Ctx`, never from input.
- Every new table has RLS enabled and pgTAP tests (allowed and denied cases).
- Never log amounts, balances, account numbers, names, emails or tokens. Log ids and error codes.
- Treat user text (descriptions, notes, names) as untrusted everywhere, especially in MCP output and LLM prompts.
- Secrets live only in environment variables, and only `NEXT_PUBLIC_*` values may reach the browser.

## Tests

- TDD: write the failing test first (see `WORKFLOW.md`).
- Place tests next to the code: `rules.test.ts` (unit), `service.int.test.ts` (integration with local Supabase), `wallet-card.test.tsx` (component). pgTAP in `supabase/tests/`, Playwright in `e2e/`.
- Name tests after behavior, with the spec id when there is one: `it("AC-2: shows the closed card statement")`.
- Mock only external edges (Resend, LLM provider, clock). Test the database and RLS for real.

## Comments and docs

- Code says *what*; comments say *why*. Delete commented-out code.
- Public functions in `index.ts` get a one-line TSDoc.
- Update the feature README in the same PR that changes the feature's behavior.

## Dependencies

- Before adding a package, check whether the platform or an existing dependency already does it.
- Runtime code never imports devDependencies **(lint)**.

## Formatting

- Prettier owns formatting **(lint)**: no semicolons, double quotes, 2 spaces, trailing commas (es5), Tailwind classes sorted. Run `pnpm format`.
