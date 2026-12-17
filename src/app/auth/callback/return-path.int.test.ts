/**
 * Chain test for the sign-in return path (audit finding F-01, T-6, AC-5, AC-6), against the
 * local Supabase stack. The real proxy, the real `signInWithGoogleAction` and the real
 * `GET /auth/callback` run in sequence; only Google's code exchange is faked, as in
 * `route.int.test.ts`.
 *
 * Contract:
 * - The proxy sends an anonymous request to `/oauth/consent?authorization_id=abc` to
 *   `/sign-in?next=<that path and query>`.
 * - `signInWithGoogleAction(next)` stores `next` in the `of-next` cookie (httpOnly, lax,
 *   path `/auth`, 10 minutes) and never puts it in the provider URL.
 * - The callback, without a `next` query, redirects a user with a workspace to that path and
 *   clears the cookie; a user with no workspace still goes to `/onboarding`.
 */
import { randomUUID } from "node:crypto"
import { NextRequest } from "next/server"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { adminSql, closeAll } from "@tests/helpers/sql"
import {
  createTestUser,
  signInTestUser,
  type TestSession,
  type TestUser,
} from "@tests/helpers/users"
import { signInWithGoogleAction } from "@/features/authentication"
import type * as SupabaseServer from "@/lib/supabase/server"
import { proxy } from "@/proxy"

const SITE = "http://localhost:3000"
const CONSENT = "/oauth/consent?authorization_id=abc"
// The browser's cookie jar and the path each cookie was set with. A request carries only
// the cookies whose path covers the page it is made on (`requestPath`).
const jar = new Map<string, string>()
const paths = new Map<string, string>()
let requestPath = "/"
const visible = (name: string) => {
  const path = paths.get(name) ?? "/"
  return path === "/" || requestPath.startsWith(`${path}/`)
}

vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () =>
      [...jar]
        .filter(([name]) => visible(name))
        .map(([name, value]) => ({ name, value })),
    get: (name: string) =>
      jar.has(name) && visible(name)
        ? { name, value: jar.get(name) }
        : undefined,
    set: (
      name: string | { name: string; value: string; path?: string },
      value?: string,
      options?: { maxAge?: number; path?: string }
    ) => {
      const n = typeof name === "string" ? name : name.name
      const v = typeof name === "string" ? (value ?? "") : name.value
      if (v === "" || options?.maxAge === 0) {
        jar.delete(n)
        paths.delete(n)
      } else {
        jar.set(n, v)
        paths.set(
          n,
          (typeof name === "string" ? options?.path : name.path) ?? "/"
        )
      }
    },
    delete: (name: string | { name: string }) => {
      const n = typeof name === "string" ? name : name.name
      jar.delete(n)
      paths.delete(n)
    },
  }),
}))
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new RedirectSignal(url)
  },
}))

class RedirectSignal extends Error {
  constructor(readonly url: string) {
    super("NEXT_REDIRECT")
  }
}

const sessions = new Map<string, TestSession>()

vi.mock("@/lib/supabase/server", async (importOriginal) => {
  const original = await importOriginal<typeof SupabaseServer>()
  return {
    ...original,
    createSupabaseServerClient: async () => {
      const client = await original.createSupabaseServerClient()
      const real = client.auth.exchangeCodeForSession.bind(client.auth)
      client.auth.exchangeCodeForSession = (async (code: string) => {
        const session = sessions.get(code)
        if (!session) return real(code)
        const { data, error } = await client.auth.setSession({
          access_token: session.accessToken,
          refresh_token: session.refreshToken,
        })
        await new Promise((r) => setTimeout(r, 50))
        if (error || !data.session) throw new Error("test session was rejected")
        return {
          data: { user: data.session.user, session: data.session },
          error: null,
        }
      }) as typeof client.auth.exchangeCodeForSession
      return client
    },
  }
})

import { GET } from "./route"

afterAll(closeAll)
beforeEach(() => {
  jar.clear()
  paths.clear()
  requestPath = "/"
  sessions.clear()
})

async function returningUser(user: TestUser) {
  const code = `code-${randomUUID()}`
  sessions.set(code, await signInTestUser(user))
  return code
}

async function withWorkspace(user: TestUser) {
  const [w] = await adminSql<{ id: string }[]>`
    insert into public.workspaces (name) values ('Home') returning id`
  await adminSql`
    insert into public.workspace_members (workspace_id, user_id, role)
    values (${w.id}, ${user.id}, 'owner')`
}

/** Anonymous request through the real proxy: the `next` it puts on `/sign-in`. */
async function nextFromProxy(path: string): Promise<string | null> {
  const response = await proxy(new NextRequest(`${SITE}${path}`))
  expect(response.status).toBe(307)
  const location = new URL(response.headers.get("location") as string)
  expect(location.pathname).toBe("/sign-in")
  return location.searchParams.get("next")
}

/** Starts sign-in with the proxy's `next` and returns the provider URL. */
async function startSignIn(next: string | null): Promise<string> {
  requestPath = "/sign-in" // the cookie on Path=/auth is not sent here
  try {
    await signInWithGoogleAction(next ?? undefined)
  } catch (e) {
    if (e instanceof RedirectSignal) return e.url
    throw e
  }
  throw new Error("sign-in did not redirect")
}

async function callback(code: string): Promise<URL> {
  requestPath = "/auth/callback"
  const url = new URL("/auth/callback", SITE)
  url.searchParams.set("code", code)
  const response = await GET(new Request(url))
  expect(response.status).toBeGreaterThanOrEqual(300)
  expect(response.status).toBeLessThan(400)
  const location = new URL(response.headers.get("location") as string, SITE)
  expect(location.origin).toBe(SITE)
  return location
}

describe("sign-in return path, end to end (F-01)", () => {
  it("AC-5: an anonymous request to the consent URL returns there after sign-in", async () => {
    const next = await nextFromProxy(CONSENT)
    expect(next).toBe(CONSENT)

    const providerUrl = await startSignIn(next)
    expect(providerUrl).not.toContain("authorization_id")
    expect(jar.get("of-next")).toBe(CONSENT)

    const user = await createTestUser()
    await withWorkspace(user)
    const landed = await callback(await returningUser(user))

    expect(`${landed.pathname}${landed.search}`).toBe(CONSENT)
    expect(jar.has("of-next")).toBe(false)
  })

  it("AC-6: a user with no workspace still lands on /onboarding and the cookie is cleared", async () => {
    await startSignIn(await nextFromProxy(CONSENT))

    const user = await createTestUser()
    const landed = await callback(await returningUser(user))

    expect(landed.pathname).toBe("/onboarding")
    expect(jar.has("of-next")).toBe(false)
  })

  it("AC-5: a sign-in started without next lands on /", async () => {
    await startSignIn(null)
    const user = await createTestUser()
    await withWorkspace(user)
    const landed = await callback(await returningUser(user))
    expect(`${landed.pathname}${landed.search}`).toBe("/")
  })

  it.each([
    ["no next", null],
    ["an invalid next", "//evil.test/x"],
  ])(
    "AC-5: a second sign-in with %s does not reuse the first one's return path",
    async (_label, second) => {
      await startSignIn(CONSENT)
      expect(jar.get("of-next")).toBe(CONSENT)
      await startSignIn(second)
      expect(jar.has("of-next")).toBe(false)

      const user = await createTestUser()
      await withWorkspace(user)
      const landed = await callback(await returningUser(user))
      expect(`${landed.pathname}${landed.search}`).toBe("/")
    }
  )

  it("AC-5: a second sign-in with a valid next replaces the first return path", async () => {
    await startSignIn(CONSENT)
    await startSignIn("/reports")
    expect(jar.get("of-next")).toBe("/reports")

    const user = await createTestUser()
    await withWorkspace(user)
    const landed = await callback(await returningUser(user))
    expect(landed.pathname).toBe("/reports")
  })
})
