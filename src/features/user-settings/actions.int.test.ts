/**
 * Integration tests for `updateLocaleAction` (ADR-0003, Phase 3, section 4.3), against the
 * local Supabase stack with real users, real Auth and RLS.
 *
 * Contract backend must follow:
 * - `updateLocaleAction(input: unknown): Promise<Result<{ preferredLocale }>>` in
 *   `src/features/user-settings/actions.ts` ("use server"), exported by the public door.
 * - It calls `getSession` first (`unauthenticated` without a valid session, counted as
 *   `user_settings_locale_update_total{outcome="unauthenticated"}`), then
 *   `updateLocale(session, input)`, which validates `{ locale }` strictly.
 * - On success it sets the `of_locale` cookie (httpOnly, SameSite=Lax, path `/`) and calls
 *   `refresh()` from `next/cache`, so the app re-renders in the new language at once (AC-31).
 *   On any failure it sets no cookie and does not refresh; a database failure is `internal_error`.
 * - Only `next/headers`, `next/cache` and the observability door are replaced here.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clientWithCookies, cookiesFor } from "@tests/helpers/cookie-client"
import { countersOf } from "@tests/helpers/signals"
import { adminSql, closeAll } from "@tests/helpers/sql"
import { createTestUser, signInTestUser } from "@tests/helpers/users"
import { resolveLocale } from "@/lib/i18n"
import { getSession } from "@/server/auth"
import type * as ServiceModule from "./service"

type Options = {
  httpOnly?: boolean
  sameSite?: string
  path?: string
  secure?: boolean
  maxAge?: number
}
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365
const jar = new Map<string, string>()
const written = new Map<string, { value: string; options?: Options }>()

vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string, options?: Options) => {
      jar.set(name, value)
      written.set(name, { value, options })
    },
  }),
}))

const refresh = vi.hoisted(() => vi.fn())
vi.mock("next/cache", () => ({ refresh }))

const fake = await vi.hoisted(async () => {
  const { createFakeObservability } = await import("@/server/observability")
  return createFakeObservability()
})
vi.mock("@/server/observability", () => fake.module)

// Only to simulate a database failure inside the service; every other call is the real one.
const failing = vi.hoisted(() => ({ next: false }))
vi.mock("./service", async (importOriginal) => {
  const actual = await importOriginal<typeof ServiceModule>()
  return {
    ...actual,
    updateLocale: (...args: Parameters<typeof actual.updateLocale>) => {
      if (failing.next) {
        failing.next = false
        return Promise.reject(new Error("connection lost"))
      }
      return actual.updateLocale(...args)
    },
  }
})

import { updateLocaleAction } from "./actions"
import { getUserSettings } from "./service"

afterAll(closeAll)

beforeEach(() => {
  jar.clear()
  written.clear()
  refresh.mockClear()
  fake.reset()
})

/** Signs in a new user; the request cookies hold their session. */
async function signedIn() {
  const user = await createTestUser()
  const cookies = await cookiesFor(await signInTestUser(user))
  for (const c of cookies) jar.set(c.name, c.value)
  return { user, cookies }
}

async function localeOf(userId: string): Promise<string | null> {
  const [row] = await adminSql<{ l: string | null }[]>`
    select preferred_locale::text as l from public.user_settings where user_id = ${userId}`
  return row?.l ?? null
}

describe("updateLocaleAction", () => {
  it("AC-31: saves pt-BR, sets the locale cookie, refreshes, and another device resolves pt-BR", async () => {
    const { user, cookies } = await signedIn()

    const result = await updateLocaleAction({ locale: "pt-BR" })

    expect(result).toEqual({ ok: true, data: { preferredLocale: "pt-BR" } })
    expect(await localeOf(user.id)).toBe("pt-BR")
    expect(written.get("of_locale")).toMatchObject({
      value: "pt-BR",
      options: {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: ONE_YEAR_SECONDS,
        secure: false,
      },
    })
    expect(refresh).toHaveBeenCalledTimes(1)

    // Another device: the same user, no locale cookie, an English browser.
    const other = await getSession({ supabase: clientWithCookies(cookies) })
    if (!other.ok) throw new Error("session expected")
    const { preferredLocale } = await getUserSettings(other.data)
    expect(
      resolveLocale({ saved: preferredLocale, acceptLanguage: "en-US,en" })
    ).toBe("pt-BR")
  })

  it("AC-31: the locale cookie is Secure in production", async () => {
    await signedIn()
    vi.stubEnv("NODE_ENV", "production")
    try {
      await updateLocaleAction({ locale: "pt-BR" })
    } finally {
      vi.unstubAllEnvs()
    }
    expect(written.get("of_locale")?.options?.secure).toBe(true)
  })

  it.each([
    ["fr-FR", { locale: "fr-FR" }],
    ["pt", { locale: "pt" }],
    ["a script tag", { locale: "<script>" }],
    ["another user's id", { locale: "pt-BR", userId: crypto.randomUUID() }],
  ])(
    "AC-32: %s returns invalid_input, the locale does not change, no cookie, no refresh",
    async (_label, input) => {
      const { user } = await signedIn()
      await updateLocaleAction({ locale: "en-US" })
      written.clear()
      refresh.mockClear()

      expect(await updateLocaleAction(input)).toMatchObject({
        ok: false,
        error: { code: "invalid_input" },
      })
      expect(await localeOf(user.id)).toBe("en-US")
      expect(written.has("of_locale")).toBe(false)
      expect(refresh).not.toHaveBeenCalled()
    }
  )

  it("AC-33, BR-14: changing the locale leaves the workspace default currency unchanged", async () => {
    const { user } = await signedIn()
    const [w] = await adminSql<{ id: string }[]>`
      insert into public.workspaces (name, default_currency) values ('Home', 'USD') returning id`
    await adminSql`
      insert into public.workspace_members (workspace_id, user_id, role)
      values (${w.id}, ${user.id}, 'owner')`

    expect(await updateLocaleAction({ locale: "pt-BR" })).toMatchObject({
      ok: true,
    })
    const [after] = await adminSql<{ c: string }[]>`
      select default_currency::text as c from public.workspaces where id = ${w.id}`
    expect(after.c).toBe("USD")
  })

  it("T-5: without a session the action returns unauthenticated, writes nothing and counts it", async () => {
    const result = await updateLocaleAction({ locale: "pt-BR" })

    expect(result).toMatchObject({
      ok: false,
      error: { code: "unauthenticated" },
    })
    expect(written.size).toBe(0)
    expect(refresh).not.toHaveBeenCalled()
    expect(countersOf(fake, "user_settings_locale_update_total")).toEqual([
      { outcome: "unauthenticated" },
    ])
  })

  it("T-6: a database failure returns internal_error without the error text, no cookie, no refresh", async () => {
    await signedIn()
    failing.next = true

    const result = await updateLocaleAction({ locale: "pt-BR" })

    expect(result).toMatchObject({
      ok: false,
      error: { code: "internal_error" },
    })
    expect(JSON.stringify(result)).not.toContain("connection lost")
    expect(written.has("of_locale")).toBe(false)
    expect(refresh).not.toHaveBeenCalled()
  })
})
