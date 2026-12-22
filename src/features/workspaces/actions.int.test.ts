/**
 * Integration tests for `updateDefaultCurrencyAction` (ADR-0003, Phase 2, section 4.3),
 * against the local Supabase stack with real users, real Auth and RLS.
 *
 * Contract backend must follow:
 * - `updateDefaultCurrencyAction(input: unknown): Promise<Result<WorkspaceSettings>>` in
 *   `src/features/workspaces/actions.ts` ("use server"), exported by the public door.
 * - It builds the request's client with `createSupabaseServerClient()`, calls `getSession`
 *   (`unauthenticated` without a valid session, AC-13) and `getCtx` (`no_membership`), then
 *   `updateDefaultCurrency(ctx, input)`, which validates `{ currency }` strictly (extra keys
 *   such as `workspaceId` are `invalid_input`, AC-12), checks `workspace:settings` (`forbidden`
 *   for a viewer, AC-9) and updates only `ctx.workspaceId`.
 * - Success returns `{ defaultCurrency }`. An unauthenticated call adds
 *   `workspace_currency_update_total{outcome="unauthenticated"}`.
 * - Only `next/headers` and the observability door are replaced here; Auth and the database are real.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import {
  clientWithCookies,
  cookiesFor,
  type Cookie,
} from "@tests/helpers/cookie-client"
import { countersOf, logsOf } from "@tests/helpers/signals"
import { adminSql, closeAll } from "@tests/helpers/sql"
import { createTestUser, signInTestUser } from "@tests/helpers/users"
import { getSession } from "@/server/auth"
import type * as ServiceModule from "./service"

const jar = new Map<string, string>()

vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => {
      jar.set(name, value)
    },
  }),
}))

const fake = await vi.hoisted(async () => {
  const { createFakeObservability } = await import("@/server/observability")
  return createFakeObservability()
})
vi.mock("@/server/observability", () => fake.module)

// Only to simulate a database failure inside the service; every other call is the real one.
const failing = vi.hoisted(() => ({ next: false, ctx: false }))
vi.mock("./service", async (importOriginal) => {
  const actual = await importOriginal<typeof ServiceModule>()
  return {
    ...actual,
    getCtx: (...args: Parameters<typeof actual.getCtx>) => {
      if (failing.ctx) {
        failing.ctx = false
        return Promise.reject(new Error("membership lookup lost"))
      }
      return actual.getCtx(...args)
    },
    updateDefaultCurrency: (
      ...args: Parameters<typeof actual.updateDefaultCurrency>
    ) => {
      if (failing.next) {
        failing.next = false
        return Promise.reject(new Error("connection lost"))
      }
      return actual.updateDefaultCurrency(...args)
    },
  }
})

import { updateDefaultCurrencyAction } from "./actions"
import type { Role } from "./schemas"
import { getCtx, getWorkspaceSettings } from "./service"

afterAll(closeAll)

beforeEach(() => {
  jar.clear()
  fake.reset()
})

function setCookies(cookies: Cookie[]) {
  jar.clear()
  for (const c of cookies) jar.set(c.name, c.value)
}

async function newWorkspace(name: string): Promise<string> {
  const [w] = await adminSql<{ id: string }[]>`
    insert into public.workspaces (name) values (${name}) returning id`
  return w.id
}

/** Signs in a new user who is a member of the workspace with the role. */
async function signedInAs(
  role: Role,
  workspaceId: string
): Promise<{ cookies: Cookie[] }> {
  const user = await createTestUser()
  await adminSql`
    insert into public.workspace_members (workspace_id, user_id, role)
    values (${workspaceId}, ${user.id}, ${role})`
  const cookies = await cookiesFor(await signInTestUser(user))
  setCookies(cookies)
  return { cookies }
}

async function currencyOf(workspaceId: string): Promise<string> {
  const [row] = await adminSql<{ c: string }[]>`
    select default_currency::text as c from public.workspaces where id = ${workspaceId}`
  return row.c
}

describe("updateDefaultCurrencyAction", () => {
  it("AC-5: the owner changes BRL to USD and the next getCtx and getWorkspaceSettings return USD", async () => {
    const workspaceId = await newWorkspace("Owner change")
    const { cookies } = await signedInAs("owner", workspaceId)

    const result = await updateDefaultCurrencyAction({ currency: "USD" })

    expect(result).toEqual({ ok: true, data: { defaultCurrency: "USD" } })
    expect(await currencyOf(workspaceId)).toBe("USD")
    const session = await getSession({ supabase: clientWithCookies(cookies) })
    if (!session.ok) throw new Error("session expected")
    const ctx = await getCtx(session.data)
    if (!ctx.ok) throw new Error("ctx expected")
    expect(ctx.data.defaultCurrency).toBe("USD")
    expect(await getWorkspaceSettings(ctx.data)).toEqual({
      defaultCurrency: "USD",
    })
  })

  it("AC-6: an admin changes BRL to USD", async () => {
    const workspaceId = await newWorkspace("Admin change")
    await signedInAs("admin", workspaceId)

    const result = await updateDefaultCurrencyAction({ currency: "USD" })

    expect(result).toEqual({ ok: true, data: { defaultCurrency: "USD" } })
    expect(await currencyOf(workspaceId)).toBe("USD")
  })

  it.each([
    ["an unsupported code", { currency: "XYZ" }],
    ["a lower-case code", { currency: "usd" }],
    ["an empty code", { currency: "" }],
    ["a 10 KB string", { currency: "x".repeat(10_000) }],
    ["SQL text", { currency: "'; drop table public.workspaces; --" }],
    ["no currency", {}],
    ["null", null],
    ["a bare string", "USD"],
  ])(
    "AC-8: %s returns invalid_input and the currency stays BRL",
    async (_label, input) => {
      const workspaceId = await newWorkspace("Invalid change")
      await signedInAs("owner", workspaceId)

      const result = await updateDefaultCurrencyAction(input)

      expect(result).toMatchObject({
        ok: false,
        error: { code: "invalid_input" },
      })
      expect(await currencyOf(workspaceId)).toBe("BRL")
    }
  )

  it("AC-9: a viewer gets forbidden and the currency stays BRL", async () => {
    const workspaceId = await newWorkspace("Viewer change")
    await signedInAs("viewer", workspaceId)

    const result = await updateDefaultCurrencyAction({ currency: "USD" })

    expect(result).toMatchObject({ ok: false, error: { code: "forbidden" } })
    expect(await currencyOf(workspaceId)).toBe("BRL")
  })

  it("a failure while resolving the context is logged and counted once, with no error text", async () => {
    const workspaceId = await newWorkspace("Failing context")
    await signedInAs("owner", workspaceId)
    failing.ctx = true

    const result = await updateDefaultCurrencyAction({ currency: "USD" })

    expect(result).toEqual({
      ok: false,
      error: {
        code: "internal_error",
        message: "Could not update the workspace currency.",
      },
    })
    expect(logsOf(fake, "workspaces.default_currency.failed")).toMatchObject([
      { level: "error", data: { code: "internal_error" } },
    ])
    expect(countersOf(fake, "workspace_currency_update_total")).toEqual([
      { outcome: "failed" },
    ])
    expect(JSON.stringify(fake.entries)).not.toContain("membership lookup lost")
    expect(await currencyOf(workspaceId)).toBe("BRL")
  })

  it("AC-12: a payload with workspace B's id is rejected and B is never changed; only ctx.workspaceId is updated", async () => {
    const a = await newWorkspace("Workspace A")
    const b = await newWorkspace("Workspace B")
    await signedInAs("owner", a)

    const forged = await updateDefaultCurrencyAction({
      currency: "JPY",
      workspaceId: b,
    })
    expect(forged).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
    })
    expect(await currencyOf(a)).toBe("BRL")
    expect(await currencyOf(b)).toBe("BRL")

    expect((await updateDefaultCurrencyAction({ currency: "JPY" })).ok).toBe(
      true
    )
    expect(await currencyOf(a)).toBe("JPY")
    expect(await currencyOf(b)).toBe("BRL")
  })

  it("AC-13: without a session the action returns unauthenticated and changes nothing", async () => {
    const workspaceId = await newWorkspace("No session")

    const result = await updateDefaultCurrencyAction({ currency: "USD" })

    expect(result).toMatchObject({
      ok: false,
      error: { code: "unauthenticated" },
    })
    expect(await currencyOf(workspaceId)).toBe("BRL")
    expect(countersOf(fake, "workspace_currency_update_total")).toEqual([
      { outcome: "unauthenticated" },
    ])
  })

  it("AC-13: a signed-in user with no workspace gets no_membership and changes nothing", async () => {
    const user = await createTestUser()
    setCookies(await cookiesFor(await signInTestUser(user)))

    const result = await updateDefaultCurrencyAction({ currency: "USD" })

    expect(result).toMatchObject({
      ok: false,
      error: { code: "no_membership" },
    })
  })

  it("BR-4: setting the same currency succeeds with no change; the result is always a supported currency under concurrent changes", async () => {
    const workspaceId = await newWorkspace("Concurrent change")
    await signedInAs("owner", workspaceId)

    expect(await updateDefaultCurrencyAction({ currency: "BRL" })).toEqual({
      ok: true,
      data: { defaultCurrency: "BRL" },
    })
    expect(await currencyOf(workspaceId)).toBe("BRL")

    const currencies = ["USD", "EUR", "JPY", "GBP", "CAD", "AUD"] as const
    const results = await Promise.all(
      currencies.map((currency) => updateDefaultCurrencyAction({ currency }))
    )
    // Each call answers with the currency it submitted, whatever the order they ran in.
    expect(results).toEqual(
      currencies.map((currency) => ({
        ok: true,
        data: { defaultCurrency: currency },
      }))
    )
    expect(currencies).toContain(await currencyOf(workspaceId))
  })

  it("a database failure comes back as a generic internal_error result, never a rejection or the error text", async () => {
    const workspaceId = await newWorkspace("Failing change")
    await signedInAs("owner", workspaceId)
    failing.next = true

    const result = await updateDefaultCurrencyAction({ currency: "USD" })

    expect(result).toEqual({
      ok: false,
      error: {
        code: "internal_error",
        message: "Could not update the workspace currency.",
      },
    })
    expect(await currencyOf(workspaceId)).toBe("BRL")
  })
})
