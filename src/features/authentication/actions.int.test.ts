/**
 * Integration tests for the authentication Server Actions (ADR-0001, Phase 3),
 * against the local Supabase stack with real users and real Auth.
 *
 * Contract backend must follow:
 * - `signInWithGoogleAction(): Promise<Result<null>>` takes no input. It builds
 *   the request's client with `createSupabaseServerClient()` and calls
 *   `signInWithOAuth({ provider: "google", options: { redirectTo:
 *   `${NEXT_PUBLIC_SITE_URL}/auth/callback` } })` (PKCE: the code verifier is
 *   stored in a cookie), then `redirect(data.url)` from `next/navigation`.
 *   If Supabase returns an error it returns `err("auth_unavailable", ...)`
 *   instead of redirecting.
 * - `signOutAction(): Promise<Result<null>>` needs only a session
 *   (`getSession`, no membership). It calls `auth.signOut({ scope: "local" })`
 *   (this session only, AC-9), then `redirect("/")`. Without a valid session
 *   it returns `err("unauthenticated", ...)` and signs nothing out.
 * - Only `next/headers` and `next/navigation` are replaced here (like Next
 *   does, `redirect` throws). Supabase Auth and the database are real; the
 *   OAuth start builds its URL locally, so Google is never called.
 */
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"
import {
  clientWithCookies,
  cookiesFor,
  type Cookie,
} from "@tests/helpers/cookie-client"
import { closeAll } from "@tests/helpers/sql"
import { stack } from "@tests/helpers/supabase-env"
import { createTestUser, signInTestUser } from "@tests/helpers/users"
import { getSession } from "@/server/auth"

// The browser's cookie jar, and the path each cookie was set with.
const jar = new Map<string, string>()
const paths = new Map<string, string>()
const setCookie = vi.fn(
  (name: string, value: string, options?: Record<string, unknown>) => {
    if (options?.maxAge === 0) {
      jar.delete(name)
      paths.delete(name)
      return
    }
    jar.set(name, value)
    paths.set(name, String(options?.path ?? "/"))
  }
)
// The actions run on `/sign-in`: the browser sends only the cookies whose path covers it.
const REQUEST_PATH = "/sign-in"
const visibleOnRequest = (name: string) => {
  const path = paths.get(name) ?? "/"
  return path === "/" || REQUEST_PATH.startsWith(`${path}/`)
}
const redirect = vi.fn((url: string) => {
  throw new RedirectSignal(url)
})

class RedirectSignal extends Error {
  constructor(readonly url: string) {
    super("NEXT_REDIRECT")
  }
}

vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () =>
      [...jar]
        .filter(([name]) => visibleOnRequest(name))
        .map(([name, value]) => ({ name, value })),
    set: setCookie,
  }),
}))
vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirect(url),
}))

import { signInWithGoogleAction, signOutAction } from "./actions"

afterAll(closeAll)

beforeEach(() => {
  jar.clear()
  paths.clear()
  setCookie.mockClear()
  redirect.mockClear()
})

function useCookies(cookies: Cookie[]) {
  jar.clear()
  for (const c of cookies) jar.set(c.name, c.value)
}

/** Runs an action the way Next does: a redirect aborts it with an exception. */
async function run(action: () => Promise<unknown>) {
  try {
    return { result: await action(), redirectedTo: undefined }
  } catch (e) {
    if (e instanceof RedirectSignal)
      return { result: undefined, redirectedTo: e.url }
    throw e
  }
}

async function signedIn() {
  const user = await createTestUser()
  const session = await signInTestUser(user)
  return { user, session, cookies: await cookiesFor(session) }
}

async function isValid(cookies: Cookie[]) {
  const result = await getSession({ supabase: clientWithCookies(cookies) })
  return result.ok
}

describe("signOutAction", () => {
  it("AC-9: after signOutAction the old access token is rejected by getSession", async () => {
    const { cookies } = await signedIn()
    expect(await isValid(cookies)).toBe(true)
    useCookies(cookies)
    await run(signOutAction)
    expect(await isValid(cookies)).toBe(false)
  })

  it("AC-9: the other sessions of the same user stay valid (scope local)", async () => {
    const { user, cookies } = await signedIn()
    const otherCookies = await cookiesFor(await signInTestUser(user))
    useCookies(cookies)
    await run(signOutAction)
    expect(await isValid(cookies)).toBe(false)
    expect(await isValid(otherCookies)).toBe(true)
  })

  it("AC-9: the action clears the auth cookie and redirects to /", async () => {
    const { cookies } = await signedIn()
    useCookies(cookies)
    const { redirectedTo } = await run(signOutAction)
    expect(redirectedTo).toBe("/")
    const cleared = setCookie.mock.calls.filter(
      ([name]) => name === cookies[0].name
    )
    expect(cleared.length).toBeGreaterThan(0)
    expect(cleared.every(([, value]) => value === "")).toBe(true)
  })

  it("AC-12: a user with no workspace can sign out (only a session is needed)", async () => {
    const { cookies } = await signedIn() // no membership is ever created for this user
    useCookies(cookies)
    const { redirectedTo } = await run(signOutAction)
    expect(redirectedTo).toBe("/")
    expect(await isValid(cookies)).toBe(false)
  })

  it("AC-9: without a session it returns unauthenticated and does not redirect", async () => {
    const { result, redirectedTo } = await run(signOutAction)
    expect(redirectedTo).toBeUndefined()
    expect(result).toMatchObject({
      ok: false,
      error: { code: "unauthenticated" },
    })
  })
})

describe("signInWithGoogleAction", () => {
  it("AC-5: takes one optional input, the return path next", () => {
    expect(signInWithGoogleAction).toHaveLength(1)
  })

  it("AC-5: redirects to the Auth authorize URL for Google with the callback as redirect_to", async () => {
    const { redirectedTo } = await run(signInWithGoogleAction)
    expect(redirectedTo).toBeDefined()
    const url = new URL(redirectedTo as string)
    expect(url.origin).toBe(new URL(stack().apiUrl).origin)
    expect(url.pathname).toBe("/auth/v1/authorize")
    expect(url.searchParams.get("provider")).toBe("google")
    expect(url.searchParams.get("redirect_to")).toBe(
      `${process.env.NEXT_PUBLIC_SITE_URL}/auth/callback`
    )
  })

  it("AC-5: uses PKCE: a code challenge in the URL and the verifier kept in a cookie", async () => {
    const { redirectedTo } = await run(signInWithGoogleAction)
    const url = new URL(redirectedTo as string)
    expect(url.searchParams.get("code_challenge")).toBeTruthy()
    expect(url.searchParams.get("code_challenge_method")).toBe("s256")
    const verifier = setCookie.mock.calls.find(([name]) =>
      /code-verifier/.test(name)
    )
    expect(verifier?.[1]).toBeTruthy()
  })

  it("AC-5: starting a sign-in creates no session", async () => {
    await run(signInWithGoogleAction)
    const authCookies = [...jar.keys()].filter((n) => !/code-verifier/.test(n))
    expect(authCookies).toEqual([])
  })

  describe("return path (F-01)", () => {
    const NEXT = "of-next"
    const CONSENT = "/oauth/consent?authorization_id=abc"
    const nextCalls = () => setCookie.mock.calls.filter(([n]) => n === NEXT)

    afterEach(() => {
      vi.unstubAllEnvs()
    })

    it.each([
      ["a plain path", "/reports"],
      ["a path with a query", CONSENT],
    ])(
      "AC-5: %s is stored in the short-lived of-next cookie before the redirect",
      async (_label, next) => {
        const { redirectedTo } = await run(() => signInWithGoogleAction(next))
        expect(redirectedTo).toBeDefined()
        expect(nextCalls()).toHaveLength(1)
        expect(nextCalls()[0][1]).toBe(next)
        expect(nextCalls()[0][2]).toMatchObject({
          httpOnly: true,
          sameSite: "lax",
          path: "/auth",
          maxAge: 600,
        })
      }
    )

    it("AC-5: the cookie is not secure outside production and secure in production", async () => {
      vi.stubEnv("NODE_ENV", "development")
      await run(() => signInWithGoogleAction("/reports"))
      expect(nextCalls()[0][2]?.secure).toBeFalsy()

      setCookie.mockClear()
      vi.stubEnv("NODE_ENV", "production")
      await run(() => signInWithGoogleAction("/reports"))
      expect(nextCalls()[0][2]?.secure).toBe(true)
    })

    it("AC-5: next never reaches the provider URL (redirect_to stays the plain callback)", async () => {
      const { redirectedTo } = await run(() => signInWithGoogleAction(CONSENT))
      const url = new URL(redirectedTo as string)
      expect(url.searchParams.get("redirect_to")).toBe(
        `${process.env.NEXT_PUBLIC_SITE_URL}/auth/callback`
      )
      expect(redirectedTo).not.toContain("consent")
      expect(redirectedTo).not.toContain("authorization_id")
    })

    it.each([
      ["no next", undefined],
      ["an empty string", ""],
      ["a protocol-relative URL", "//evil.test/x"],
      ["a backslash trick", "/\\evil.test"],
      ["an encoded slash", "/%2Fevil.test"],
      ["an encoded backslash", "/%5Cevil.test"],
      ["an absolute URL", "https://evil.test/x"],
      ["a path without a leading slash", "evil.test"],
      ["a control character", "/a\r\nSet-Cookie: x=1"],
    ])(
      // The cookie has Path=/auth, so the request to /sign-in never carries it:
      // the expiration is always sent, whatever the request shows.
      "AC-5: %s stores no return path, expires of-next and sign-in still starts (T-6)",
      async (_label, next) => {
        const { result, redirectedTo } = await run(() =>
          signInWithGoogleAction(next)
        )
        expect(result).toBeUndefined()
        expect(redirectedTo).toBeDefined()
        expect(new URL(redirectedTo as string).pathname).toBe(
          "/auth/v1/authorize"
        )
        expect(nextCalls()).toHaveLength(1)
        expect(nextCalls()[0][1]).toBe("")
        expect(nextCalls()[0][2]).toMatchObject({ path: "/auth", maxAge: 0 })
        expect(jar.has(NEXT)).toBe(false)
      }
    )

    it.each([
      ["no next", undefined],
      ["an invalid next", "//evil.test/x"],
    ])(
      "AC-5: %s clears a stale of-next cookie that the request does not carry (Path=/auth)",
      async (_label, next) => {
        setCookie(NEXT, CONSENT, { path: "/auth", maxAge: 600 }) // stored in the browser
        setCookie.mockClear()
        const { redirectedTo } = await run(() => signInWithGoogleAction(next))
        expect(redirectedTo).toBeDefined()
        expect(nextCalls()).toHaveLength(1)
        expect(nextCalls()[0][1]).toBe("")
        expect(nextCalls()[0][2]).toMatchObject({ path: "/auth", maxAge: 0 })
        expect(jar.has(NEXT)).toBe(false)
      }
    )

    it("AC-5: a valid next after a stale cookie replaces it instead of clearing it", async () => {
      setCookie(NEXT, CONSENT, { path: "/auth", maxAge: 600 })
      setCookie.mockClear()
      await run(() => signInWithGoogleAction("/reports"))
      expect(nextCalls()).toHaveLength(1)
      expect(nextCalls()[0][1]).toBe("/reports")
      expect(nextCalls()[0][2]).toMatchObject({ path: "/auth", maxAge: 600 })
    })

    it("AC-5: a non-string next is ignored", async () => {
      const { redirectedTo } = await run(() =>
        signInWithGoogleAction({ a: 1 } as unknown as string)
      )
      expect(redirectedTo).toBeDefined()
      expect(nextCalls()).toHaveLength(1)
      expect(nextCalls()[0][1]).toBe("")
      expect(nextCalls()[0][2]).toMatchObject({ path: "/auth", maxAge: 0 })
    })
  })
})
