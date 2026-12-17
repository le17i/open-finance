# Coding conventions · Open Finance

Good practices for everyday code. Structure and import rules are in [`ARCHITECTURE.md`](ARCHITECTURE.md); business rules are in [`DOMAIN.md`](DOMAIN.md). Items marked **(lint)** fail `pnpm check`.

## Design principles

Reviewed by humans and by the `auditor` (not lint). Apply them with judgment; do not add a pattern the code does not need.

**SOLID, as it applies here**
- **Single responsibility:** one reason to change per module. Adapters, services, queries and rules already split by role (`ARCHITECTURE.md`); keep each function to one job.
- **Open/closed:** extend by adding, not by editing branches. Prefer a lookup table or a strategy over a growing `if`/`switch` (e.g. one handler per transaction type or recurrence kind).
- **Liskov:** anything that replaces another (a fake for a tool layer, a different strategy) honors the same contract, inputs and `Result` shapes.
- **Interface segregation:** small, focused function signatures and types; do not pass a whole `Ctx` or entity when two fields are needed.
- **Dependency inversion:** features depend on the layer's contract (`@/lib/email`), not on the vendor. Pass collaborators in (arguments, factory) so tests can fake them.

**Clean code**
- Names say intent (`closeStatement`, `isOverdue`); no abbreviations or comments that restate the code.
- Small functions, early returns, no deep nesting; at most three or four parameters, otherwise an object with a Zod type.
- No duplicated knowledge (DRY), but do not merge code that only looks alike. No dead code, no commented-out code, no speculative generality (YAGNI).
- Pure functions for logic (`rules.ts`); keep I/O at the edges.
- Make illegal states unrepresentable: discriminated unions and Zod instead of flags and optional fields.

**JavaScript and TypeScript patterns**
Use a known pattern when it removes a real problem, and name it in the code or JSDoc.
- **Factory / `createX(deps)`** to build layers and services with injected collaborators.
- **Strategy (map of functions)** instead of conditionals on a type or kind.
- **Adapter** for every external tool (`ARCHITECTURE.md`, section 8).
- **Result (`Ok`/`Err`)** for expected failures instead of exceptions.
- **Builder / options object** for functions with many optional inputs.
- **Pure function composition, `map`/`filter`/`reduce`,** and immutability (`const`, spreads, `readonly`) over loops that mutate.
- **Module singleton only for stateless or configured-once clients** (logger, db client); never for request state.
- **Observer through events** (Inngest events) for upward communication between features.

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
- Put money math in `rules.ts` or `src/lib/money/` and unit test it.
- Supported currencies: the seven in `src/lib/money/currencies.ts` (`SUPPORTED_CURRENCIES`, validated with `currencySchema`), each with its ISO 4217 minor-unit digits (`CURRENCY_MINOR_DIGITS`: `JPY` 0, the others 2). Supported locales: `en-US` and `pt-BR` (a user preference).
- Format only in the UI with `formatMoney(minor, currency, locale)` from `@/lib/money`, which uses the currency's digits. Turn typed amounts into minor units with `parseMoneyInput(text, currency, locale)`, never with `Number` or `parseFloat`. Numbers in tables are right-aligned with `tabular-nums`.
- Store timestamps as `timestamptz` (UTC). Store due dates and statement dates as `date` (no time). Compute "today" and month boundaries in the user's time zone.

## Language and translations

- Every user-facing string comes from the dictionaries in `src/i18n/dictionaries/` and is read with `createTranslator` from `@/lib/i18n`. `en-us.ts` defines the shape; every other locale is declared `satisfies Dictionary`, so a missing or extra key fails `pnpm typecheck`, and `dictionaries.test.ts` checks that no text is empty or untranslated and that `{params}` match (BR-15).
- The locale of a request comes from `getRequestLocale` in `src/server/i18n` (saved preference, then the `of_locale` cookie, then `Accept-Language`, then `en-US`), never from `user_metadata` or the URL. Routes load the dictionary with `getDictionary(locale)` on the server and pass texts down as props.
- Format dates with `formatDate(date, locale, style)` from `@/lib/i18n` (`short`: month and day; `long`: with the year).
- Texts are plain strings: values are inserted as text, never as HTML.

## Security and privacy

- The caller's `userId`, `workspaceId` and role come from `Ctx`, never from input.
- Every new table has RLS enabled and pgTAP tests (allowed and denied cases).
- Log ids and error codes. Amounts and balances are fine when tied to an id. Never log personal data (names, emails, phones, addresses, document, card or account numbers), free-text descriptions or tokens.
- Treat user text (descriptions, notes, names) as untrusted everywhere, especially in MCP output and LLM prompts.
- Secrets live only in environment variables, and only `NEXT_PUBLIC_*` values may reach the browser.

## Tests

- TDD: write the failing test first (see `WORKFLOW.md`).
- Place tests next to the code: `rules.test.ts` (unit), `service.int.test.ts` (integration with local Supabase), `wallet-card.test.tsx` (component). pgTAP in `supabase/tests/`, Playwright in `e2e/`.
- Name tests after behavior, with the spec id when there is one: `it("AC-2: shows the closed card statement")`.
- Mock only external edges, through the layer's fake (email, jobs, LLM provider, clock). Test the database and RLS for real.

## Comments and docs

Two tools, two jobs. **JSDoc** documents code that other files call. **Single-line comments** explain the one complex spot inside a function.

### JSDoc for code that serves other places

- Every exported function in a feature's `service.ts`, `rules.ts` and `index.ts`, and in `src/lib` and `src/server`, has a JSDoc block **(lint)**. These are the functions that Server Actions, MCP tools, jobs and other features call, so their contract must be readable without opening the body.
- The block has a **description** of what the function does and when to use it, a `@param` with a description for every parameter, and `@returns` (with a description) when it returns something **(lint)**.
- Add `@throws` when the function can throw on purpose, and `@example` for non-obvious usage. Mention business rules by id (`BR-3`) and the error `code`s a `Result` can return.
- **Never repeat types in JSDoc** (`@param {string} id`): TypeScript owns the types **(lint)**.
- Keep it short and true. Update the block in the same change that changes the behavior.
- Components, hooks, routes and private helpers do not need JSDoc; a good name and a type are enough.

```ts
/**
 * Closes a credit card statement and creates the invoice payment on a bank account.
 *
 * The payment is an internal movement: reports exclude it from spending (BR-4).
 *
 * @param ctx - Authenticated request context.
 * @param input - Statement to close and the bank account that pays it.
 * @returns The closed statement, or `statement_already_closed` / `wallet_not_found`.
 */
export async function closeStatement(
  ctx: Ctx,
  input: CloseStatementInput
): Promise<Result<Statement>> {
  // ...
}
```

### Comments on complex parts

- Put **one short single-line comment** (`//`) above each part that is hard to understand: a non-obvious rule, a workaround, a performance or security reason, a tricky query, a regex, a date or money edge case.
- The comment says **why** (or what the reader cannot see), not what the next line does. If you need several lines, the code probably needs to be split into named functions first.
- Do not comment obvious code, and delete commented-out code. Do not add block comments to explain every step.

```ts
// Closing day 31 falls on the last day of shorter months, so clamp it first.
const closing = clampDay(card.closingDay, month)

// Set local: the claims must not leak to the next request on this pooled connection.
await tx.execute(sql`select set_config('request.jwt.claims', ${claims}, true)`)
```

### Other docs

- Update the feature README in the same PR that changes the feature's behavior.
- Behavior and decisions live in the spec and the ADR, not in comments.
- Draw flows, data models and statuses as Mermaid blocks in specs, ADRs, feature READMEs and PR descriptions, following [`docs/DIAGRAMS.md`](DIAGRAMS.md). Update them in the same PR as the behavior.

## Tools and logging

- Never import a tool SDK (`resend`, `@supabase/*`, `inngest`, `drizzle-orm`, `@opentelemetry/*`, `pino`) outside its layer. See `ARCHITECTURE.md`, section 8. Inngest functions are the exception and import `inngest` directly. **(lint)**
- Log only through the logger, with `context`, `action`, `actor` and `message`; put details in `data`. No `console.*`. **(lint)**
- In tests, fake the layer (its `fake.ts`), not the vendor SDK.

## Dependencies

- Before adding a package, check whether the platform or an existing dependency already does it.
- Runtime code never imports devDependencies **(lint)**.

## Formatting

- Prettier owns formatting **(lint)**: no semicolons, double quotes, 2 spaces, trailing commas (es5), Tailwind classes sorted. Run `pnpm format`.
