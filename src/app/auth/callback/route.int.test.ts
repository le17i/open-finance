/**
 * Integration tests for `GET /auth/callback` (ADR-0001, Phase 3, section 4.3),
 * against the local Supabase stack with real users, real Auth and RLS.
 *
 * Contract backend must follow:
 * - `GET(request: Request): Promise<Response>` exported from `route.ts`; it
 *   returns a redirect `Response` (for example `NextResponse.redirect`), it
 *   does not call `redirect()` from `next/navigation`. Redirect targets are
 *   built on the site's own origin.
 * - It builds the client with `createSupabaseServerClient()` from
 *   `@/lib/supabase/server` (cookie session through `next/headers`), calls
 *   `authentication.completeSignIn({ supabase }, query)` with the raw query
 *   (`Object.fromEntries(searchParams)`), then `getSession({ supabase })` and
 *   `onboarding.getNextStep(session)`:
 *     - `auth_cancelled`   -> `/?auth_error=access_denied`
 *     - `auth_unavailable` -> `/?auth_error=auth_unavailable`
 *     - step `done`        -> the validated `next`, or `/`
 *     - step `workspace`   -> `/onboarding` (`next` is not used)
 *   If `getSession` fails after an exchange that succeeded, it answers
 *   `/?auth_error=auth_unavailable`. It never creates a workspace.
 * - Only Google's code exchange edge is faked: `exchangeCodeForSession` on the
 *   client is replaced so a code maps to a real, pre-minted session of a real
 *   user (cookies are written the way the SDK does), or to a provider failure.
 *   Cookies (`next/headers`) are an in-memory jar; Auth and the database are real.
 */
import { randomUUID } from "node:crypto"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { clientWithCookies } from "@tests/helpers/cookie-client"
import { adminSql, closeAll } from "@tests/helpers/sql"
import {
  createTestUser,
  signInTestUser,
  type TestSession,
  type TestUser,
} from "@tests/helpers/users"
import { getCtx } from "@/features/workspaces"
import type * as SupabaseServer from "@/lib/supabase/server"
import { getSession } from "@/server/auth"

const SITE = "http://localhost:3000"

const jar = new Map<string, string>()

vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    get: (name: string) =>
      jar.has(name) ? { name, value: jar.get(name) } : undefined,
    set: (
      name: string | { name: string; value: string },
      value?: string,
      options?: { maxAge?: number }
    ) => {
      const n = typeof name === "string" ? name : name.name
      const v = typeof name === "string" ? (value ?? "") : name.value
      // Clearing is a set with an empty value or maxAge 0, or a delete.
      if (v === "" || options?.maxAge === 0) jar.delete(n)
      else jar.set(n, v)
    },
    delete: (name: string | { name: string }) => {
      jar.delete(typeof name === "string" ? name : name.name)
    },
  }),
}))

/** What Google's code exchange does for a given code. */
type Provider = { kind: "session"; session: TestSession } | { kind: "throws" }

const provider = new Map<string, Provider>()
const exchangeCalls = vi.fn()

vi.mock("@/lib/supabase/server", async (importOriginal) => {
  const original = await importOriginal<typeof SupabaseServer>()
  return {
    ...original,
    createSupabaseServerClient: async () => {
      const client = await original.createSupabaseServerClient()
      const real = client.auth.exchangeCodeForSession.bind(client.auth)
      client.auth.exchangeCodeForSession = (code: string) =>
        fakeExchange(client, real, code)
      return client
    },
  }
})

type Client = Awaited<
  ReturnType<typeof SupabaseServer.createSupabaseServerClient>
>
type Exchanged = Awaited<ReturnType<Client["auth"]["exchangeCodeForSession"]>>

/** The only fake: Google's side. A good code yields a real session of a real user. */
async function fakeExchange(
  client: Client,
  real: Client["auth"]["exchangeCodeForSession"],
  code: string
): Promise<Exchanged> {
  exchangeCalls(code)
  const outcome = provider.get(code)
  if (outcome?.kind === "throws") throw new TypeError("fetch failed")
  if (outcome?.kind !== "session") {
    // A real Auth server rejecting a code it never issued: a real provider-side error.
    return real(code)
  }
  const { data, error } = await client.auth.setSession({
    access_token: outcome.session.accessToken,
    refresh_token: outcome.session.refreshToken,
  })
  // The SDK writes the cookies from an auth state listener; let it run.
  await new Promise((r) => setTimeout(r, 50))
  if (error || !data.session) throw new Error("test session was rejected")
  return {
    data: { user: data.session.user, session: data.session },
    error: null,
  }
}

import { GET } from "./route"

afterAll(closeAll)

beforeEach(() => {
  jar.clear()
  provider.clear()
  exchangeCalls.mockClear()
})

/** A real user with a real session, ready to come back from Google with a code. */
async function userReturningFromGoogle(user?: TestUser) {
  const u = user ?? (await createTestUser())
  const session = await signInTestUser(u)
  const code = `code-${randomUUID()}`
  provider.set(code, { kind: "session", session })
  return { user: u, code }
}

async function withWorkspace(user: TestUser, name = "Home") {
  const [w] = await adminSql<{ id: string }[]>`
    insert into public.workspaces (name) values (${name}) returning id`
  await adminSql`
    insert into public.workspace_members (workspace_id, user_id, role)
    values (${w.id}, ${user.id}, 'owner')`
  return w.id
}

function callback(query: Record<string, string>): Promise<Response> {
  const url = new URL("/auth/callback", SITE)
  for (const [key, value] of Object.entries(query))
    url.searchParams.set(key, value)
  return GET(new Request(url))
}

/** Where a redirect points: path and query, after checking it stays on the site's origin. */
function target(response: Response): string {
  expect(response.status).toBeGreaterThanOrEqual(300)
  expect(response.status).toBeLessThan(400)
  const location = response.headers.get("location")
  expect(location).toBeTruthy()
  const url = new URL(location as string, SITE)
  expect(url.origin).toBe(SITE)
  return `${url.pathname}${url.search}`
}

/** Auth cookies in the jar; the PKCE verifier is not a session. */
function sessionCookies(): string[] {
  return [...jar.keys()].filter((name) => !/code-verifier/.test(name))
}

async function counts(userId: string) {
  const [row] = await adminSql<
    { users: number; workspaces: number; members: number }[]
  >`
    select
      (select count(*)::int from auth.users) as users,
      (select count(*)::int from public.workspaces) as workspaces,
      (select count(*)::int from public.workspace_members where user_id = ${userId}) as members`
  return row
}

/** The user's settings rows (AC-40): exactly one is expected after a sign-in. */
async function settingsOf(userId: string) {
  return adminSql<{ locale: string | null; done: Date | null }[]>`
    select preferred_locale::text as locale, onboarding_complete_at as done
    from public.user_settings where user_id = ${userId}`
}

describe("GET /auth/callback", () => {
  it("AC-5: a second sign-in keeps one user and one workspace and redirects into the app", async () => {
    const { user, code: first } = await userReturningFromGoogle()
    await withWorkspace(user)
    const before = await counts(user.id)

    expect(target(await callback({ code: first }))).toBe("/")
    jar.clear()
    const { code: second } = await userReturningFromGoogle(user)
    expect(target(await callback({ code: second }))).toBe("/")

    expect(sessionCookies().length).toBeGreaterThan(0)
    expect(await counts(user.id)).toEqual(before)
    const [same] = await adminSql<{ n: number }[]>`
      select count(*)::int as n from auth.users where email = ${user.email}`
    expect(same.n).toBe(1)
  })

  it("AC-5: a valid next is where a user with a workspace lands", async () => {
    const { user, code } = await userReturningFromGoogle()
    await withWorkspace(user)
    expect(target(await callback({ code, next: "/reports/2026?tab=a" }))).toBe(
      "/reports/2026?tab=a"
    )
  })

  it("AC-6: sign-in of a user with no workspace redirects to /onboarding and creates nothing", async () => {
    const { user, code } = await userReturningFromGoogle()
    const before = await counts(user.id)

    expect(target(await callback({ code }))).toBe("/onboarding")

    expect(sessionCookies().length).toBeGreaterThan(0) // signed in, no workspace yet
    expect(await counts(user.id)).toEqual(before)
    expect(before.members).toBe(0)
  })

  it("AC-40: the first sign-in creates one settings row with no locale and no completion; a second keeps it", async () => {
    const { user, code } = await userReturningFromGoogle()
    await callback({ code })
    expect(await settingsOf(user.id)).toEqual([{ locale: null, done: null }])

    await adminSql`
      update public.user_settings set preferred_locale = 'pt-BR' where user_id = ${user.id}`
    jar.clear()
    const again = await userReturningFromGoogle(user)
    await callback({ code: again.code })
    expect(await settingsOf(user.id)).toEqual([{ locale: "pt-BR", done: null }])
  })

  it("AC-6: a user with no workspace goes to /onboarding even when next is set", async () => {
    const { code } = await userReturningFromGoogle()
    expect(target(await callback({ code, next: "/reports" }))).toBe(
      "/onboarding"
    )
  })

  it.each([
    ["a protocol-relative URL", "//evil.test/x"],
    ["an absolute URL", "https://evil.test/x"],
    ["a backslash trick", "/\\evil.test"],
    ["an encoded slash", "/%2Fevil.test"],
    ["an encoded backslash", "/%5Cevil.test"],
    ["a javascript URL", "javascript:alert(1)"],
    ["a path without a leading slash", "evil.test"],
    ["a control character", "/a\r\nSet-Cookie: x=1"],
  ])(
    "AC-5: %s in next falls back to / and never leaves the site (T-6)",
    async (_label, next) => {
      const { user, code } = await userReturningFromGoogle()
      await withWorkspace(user)
      const response = await callback({ code, next })
      expect(target(response)).toBe("/")
      expect(response.headers.get("location")).not.toContain("evil")
    }
  )

  it.each([
    ["only the error", { error: "access_denied" }],
    [
      "the error with a description",
      { error: "access_denied", error_description: "The user denied access" },
    ],
  ])("AC-7: %s creates nothing and sets no session", async (_label, query) => {
    const user = await createTestUser()
    const before = await counts(user.id)

    const response = await callback(query)

    expect(target(response)).toBe("/?auth_error=access_denied")
    expect(sessionCookies()).toEqual([])
    expect(exchangeCalls).not.toHaveBeenCalled()
    expect(await counts(user.id)).toEqual(before)
  })

  it("AC-7: an error wins over a code in the same callback: no exchange, no session", async () => {
    const { user, code } = await userReturningFromGoogle()
    const before = await counts(user.id)

    const response = await callback({ error: "access_denied", code })

    expect(target(response)).toBe("/?auth_error=access_denied")
    expect(sessionCookies()).toEqual([])
    expect(exchangeCalls).not.toHaveBeenCalled()
    expect(await counts(user.id)).toEqual(before)
  })

  it.each<[string, Provider | undefined, Record<string, string>]>([
    ["Auth rejects the code", undefined, { code: "bad" }],
    ["the exchange throws (network)", { kind: "throws" }, { code: "bad" }],
    ["there is no code", undefined, {}],
  ])(
    "AC-8: when %s it redirects with a code and leaves no records or session",
    async (_label, outcome, query) => {
      const user = await createTestUser()
      if (outcome && query.code) provider.set(query.code, outcome)
      const before = await counts(user.id)

      const response = await callback(query)

      expect(target(response)).toBe("/?auth_error=auth_unavailable")
      expect(response.headers.get("location")).not.toContain("bad")
      expect(sessionCookies()).toEqual([])
      expect(await counts(user.id)).toEqual(before)
    }
  )

  it("AC-15: sign-in after an Auth email change reaches the same workspace", async () => {
    const user = await createTestUser()
    const workspaceId = await withWorkspace(user)
    const changed: TestUser = { id: user.id, email: `changed-${user.email}` }
    await adminSql`
      update auth.users set email = ${changed.email} where id = ${user.id}`
    const before = await counts(user.id)
    const { code } = await userReturningFromGoogle(changed)

    expect(target(await callback({ code }))).toBe("/")

    expect(await counts(user.id)).toEqual(before)
    const cookies = [...jar].map(([name, value]) => ({ name, value }))
    const session = await getSession({ supabase: clientWithCookies(cookies) })
    if (!session.ok) throw new Error("the callback left no valid session")
    const ctx = await getCtx(session.data)
    expect(ctx).toMatchObject({ ok: true, data: { workspaceId } })
  })

  it("AC-5: the session the callback sets is the real session of the returning user", async () => {
    const { user, code } = await userReturningFromGoogle()
    await callback({ code })
    const cookies = [...jar].map(([name, value]) => ({ name, value }))
    const session = await getSession({ supabase: clientWithCookies(cookies) })
    expect(session).toMatchObject({ ok: true, data: { userId: user.id } })
  })

  describe("return path cookie (F-01)", () => {
    const NEXT = "of-next"
    const CONSENT = "/oauth/consent?authorization_id=abc"

    it("AC-5: the of-next cookie is where a user with a workspace lands, and it is cleared", async () => {
      const { user, code } = await userReturningFromGoogle()
      await withWorkspace(user)
      jar.set(NEXT, CONSENT)

      expect(target(await callback({ code }))).toBe(CONSENT)
      expect(jar.has(NEXT)).toBe(false)
    })

    it("AC-5: a valid next in the query wins over the cookie, and the cookie is still cleared", async () => {
      const { user, code } = await userReturningFromGoogle()
      await withWorkspace(user)
      jar.set(NEXT, CONSENT)

      expect(target(await callback({ code, next: "/reports" }))).toBe(
        "/reports"
      )
      expect(jar.has(NEXT)).toBe(false)
    })

    it("AC-5: an invalid next in the query falls back to a valid cookie", async () => {
      const { user, code } = await userReturningFromGoogle()
      await withWorkspace(user)
      jar.set(NEXT, CONSENT)

      expect(target(await callback({ code, next: "//evil.test/x" }))).toBe(
        CONSENT
      )
    })

    it.each([
      ["a protocol-relative URL", "//evil.test/x"],
      ["a backslash trick", "/\\evil.test"],
      ["an encoded slash", "/%2fevil.test"],
      ["an encoded backslash", "/%5cevil.test"],
      ["an absolute URL", "https://evil.test/x"],
      ["a path without a leading slash", "evil.test"],
      ["a control character", "/a\r\nSet-Cookie: x=1"],
      ["an empty value", ""],
    ])(
      "AC-5: %s in the cookie falls back to / and never leaves the site (T-6, P-6)",
      async (_label, value) => {
        const { user, code } = await userReturningFromGoogle()
        await withWorkspace(user)
        jar.set(NEXT, value)

        const response = await callback({ code })

        expect(target(response)).toBe("/")
        expect(response.headers.get("location")).not.toContain("evil")
        expect(jar.has(NEXT)).toBe(false)
      }
    )

    it("AC-6: a user with no workspace goes to /onboarding even with the cookie, and it is cleared", async () => {
      const { code } = await userReturningFromGoogle()
      jar.set(NEXT, CONSENT)

      expect(target(await callback({ code }))).toBe("/onboarding")
      expect(jar.has(NEXT)).toBe(false)
    })

    it("AC-5: without the cookie or the query the user lands on /", async () => {
      const { user, code } = await userReturningFromGoogle()
      await withWorkspace(user)
      expect(target(await callback({ code }))).toBe("/")
    })

    it("AC-7: the cookie is cleared when the user cancels at the provider", async () => {
      jar.set(NEXT, CONSENT)
      expect(target(await callback({ error: "access_denied" }))).toBe(
        "/?auth_error=access_denied"
      )
      expect(jar.has(NEXT)).toBe(false)
    })

    it.each<[string, Provider | undefined, Record<string, string>]>([
      ["Auth rejects the code", undefined, { code: "bad" }],
      ["the exchange throws", { kind: "throws" }, { code: "bad" }],
      ["there is no code", undefined, {}],
    ])(
      "AC-8: the cookie is cleared and not followed when %s",
      async (_label, outcome, query) => {
        if (outcome && query.code) provider.set(query.code, outcome)
        jar.set(NEXT, CONSENT)

        const response = await callback(query)

        expect(target(response)).toBe("/?auth_error=auth_unavailable")
        expect(jar.has(NEXT)).toBe(false)
      }
    )
  })
})
