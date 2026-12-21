/**
 * Signals of `updateDefaultCurrency` (ADR-0003, section 8.1, row `updateDefaultCurrencyAction`,
 * and BR-8), against the local Supabase stack with real users and RLS. Only the
 * observability door (ADR-0002) is replaced by its in-memory fake.
 *
 * Contract observability must follow in `service.ts`:
 * - Every call runs in a span `workspaces.update_default_currency` (attribute `outcome`) and adds
 *   one `workspace_currency_update_total{outcome}` and one
 *   `workspace_currency_update_duration_ms{outcome}`; `outcome` is `ok`, `forbidden` or `invalid_input`.
 * - A change: `info` `workspaces.default_currency.changed`, `actor = { type: "user", id: userId }`,
 *   `data = { workspaceId, from, to, role }`. The same value again is `ok` with no `changed` line.
 * - A rejection: `warn` `workspaces.default_currency.rejected`, `data = { workspaceId, code }`.
 * - Never the workspace name, the display name or the email.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import {
  countersOf,
  expectAllowlisted,
  expectNoPersonalData,
  logsOf,
} from "@tests/helpers/signals"
import { adminSql, closeAll } from "@tests/helpers/sql"
import { createTestUser } from "@tests/helpers/users"
import { withUserDb } from "@/server/db/with-user-db"
import type { Role } from "./schemas"
import { updateDefaultCurrency, type Ctx } from "./service"

const fake = await vi.hoisted(async () => {
  const { createFakeObservability } = await import("@/server/observability")
  return createFakeObservability()
})
vi.mock("@/server/observability", () => fake.module)

afterAll(closeAll)
beforeEach(() => fake.reset())

/** The span, counter and duration of one call must all carry the same outcome. */
function expectOutcome(outcome: "ok" | "forbidden" | "invalid_input") {
  expect(countersOf(fake, "workspace_currency_update_total")).toEqual([
    { outcome },
  ])
  expect(fake.durations).toMatchObject([
    {
      name: "workspace_currency_update_duration_ms",
      attributes: { outcome },
    },
  ])
  expect(
    fake.spans.find((s) => s.name === "workspaces.update_default_currency")
  ).toMatchObject({ status: "ok", attributes: { outcome } })
}

const NAME = "Ana's household"
const DISPLAY_NAME = "Ana Quality Tester"

async function memberCtx(role: Role): Promise<Ctx & { email: string }> {
  const user = await createTestUser({ displayName: DISPLAY_NAME })
  const [w] = await adminSql<{ id: string }[]>`
    insert into public.workspaces (name) values (${NAME}) returning id`
  const [m] = await adminSql<{ id: string }[]>`
    insert into public.workspace_members (workspace_id, user_id, role)
    values (${w.id}, ${user.id}, ${role}) returning id`
  return {
    userId: user.id,
    displayName: DISPLAY_NAME,
    email: user.email,
    db: (fn) => withUserDb({ sub: user.id, role: "authenticated" }, fn),
    workspaceId: w.id,
    memberId: m.id,
    role,
    defaultCurrency: "BRL",
  }
}

describe("updateDefaultCurrency signals", () => {
  it("BR-8: a change logs workspaces.default_currency.changed with ids, from and to only", async () => {
    const ctx = await memberCtx("admin")
    const result = await updateDefaultCurrency(ctx, { currency: "USD" })
    expect(result.ok).toBe(true)
    expect(logsOf(fake, "workspaces.default_currency.changed")).toEqual([
      expect.objectContaining({
        level: "info",
        actor: { type: "user", id: ctx.userId },
        data: {
          workspaceId: ctx.workspaceId,
          from: "BRL",
          to: "USD",
          role: "admin",
        },
      }),
    ])
    expectOutcome("ok")
    expectAllowlisted(fake)
    expectNoPersonalData(fake, [NAME, DISPLAY_NAME, ctx.email])
  })

  it("BR-4: the same currency again counts ok and logs no change", async () => {
    const ctx = await memberCtx("owner")
    expect((await updateDefaultCurrency(ctx, { currency: "BRL" })).ok).toBe(
      true
    )
    expect(logsOf(fake, "workspaces.default_currency.changed")).toEqual([])
    expectOutcome("ok")
    expectAllowlisted(fake)
    expectNoPersonalData(fake, [NAME, DISPLAY_NAME, ctx.email])
  })

  it("section 8.1: a viewer's attempt logs a forbidden rejection and counts it", async () => {
    const ctx = await memberCtx("viewer")
    await updateDefaultCurrency(ctx, { currency: "USD" })
    expect(logsOf(fake, "workspaces.default_currency.rejected")).toEqual([
      expect.objectContaining({
        level: "warn",
        actor: { type: "user", id: ctx.userId },
        data: { workspaceId: ctx.workspaceId, code: "forbidden" },
      }),
    ])
    expect(logsOf(fake, "workspaces.default_currency.changed")).toEqual([])
    expectOutcome("forbidden")
    expectAllowlisted(fake)
    expectNoPersonalData(fake, [NAME, DISPLAY_NAME, ctx.email])
  })

  it("section 8.1: invalid input logs an invalid_input rejection without the input", async () => {
    const ctx = await memberCtx("owner")
    const hostile = `${ctx.email} <script>`
    await updateDefaultCurrency(ctx, { currency: hostile })
    expect(logsOf(fake, "workspaces.default_currency.rejected")).toEqual([
      expect.objectContaining({
        level: "warn",
        data: { workspaceId: ctx.workspaceId, code: "invalid_input" },
      }),
    ])
    expectOutcome("invalid_input")
    expectAllowlisted(fake)
    expectNoPersonalData(fake, [NAME, DISPLAY_NAME, hostile, ctx.email])
  })
})
