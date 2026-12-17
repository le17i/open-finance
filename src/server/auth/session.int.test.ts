/**
 * Integration tests for `getSession` (ADR-0001, Phase 3), against the local
 * Supabase stack with real users and real Auth.
 *
 * Contract backend must follow (chosen shape, injected client):
 * - `getSession({ supabase }): Promise<Result<AuthSession>>`, exported from
 *   `@/server/auth`. `supabase` is the request's client from `@/lib/supabase`
 *   (the entry point builds it from the cookies; tests build it with the same
 *   `@supabase/ssr` package over fixed cookies, see `tests/helpers/cookie-client.ts`).
 *   A bearer-token source is added in Phase 4.
 * - Valid session: `ok` with `{ userId, displayName?, db }`. The user is
 *   verified with `supabase.auth.getUser()` (asks the Auth server), never with
 *   `getSession()` / the cookie contents. `displayName` comes from the
 *   `full_name` metadata. `db(fn)` runs `fn` under `withUserDb` as that user.
 * - Anything else: `err("unauthenticated", ...)`. It never throws.
 */
import { afterAll, describe, expect, it, vi } from "vitest"
import {
  clientWithCookies,
  cookiesFor,
  forgeJwt,
  mapStoredSession,
  withAlteredPayload,
  withAlteredSignature,
} from "@tests/helpers/cookie-client"
import { closeAll } from "@tests/helpers/sql"
import { stack } from "@tests/helpers/supabase-env"
import { createTestUser, signInTestUser } from "@tests/helpers/users"
import { getSession } from "@/server/auth"

afterAll(closeAll)

/** Stands in for any feature code behind an entry point: it must never run for a rejected session. */
const featureCode = vi.fn()

async function resolve(cookies: { name: string; value: string }[]) {
  const result = await getSession({ supabase: clientWithCookies(cookies) })
  if (result.ok) featureCode(result.data)
  return result
}

function expectUnauthenticated(result: Awaited<ReturnType<typeof resolve>>) {
  expect(result.ok).toBe(false)
  if (!result.ok) expect(result.error.code).toBe("unauthenticated")
  expect(featureCode).not.toHaveBeenCalled()
}

async function signedIn(displayName?: string) {
  const user = await createTestUser({ displayName })
  const session = await signInTestUser(user)
  return { user, session, cookies: await cookiesFor(session) }
}

describe("getSession", () => {
  it("AC-11: a valid session returns the user id, the display name and a db function", async () => {
    featureCode.mockClear()
    const { user, cookies } = await signedIn("Ana Souza")
    const result = await resolve(cookies)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.userId).toBe(user.id)
    expect(result.data.displayName).toBe("Ana Souza")
    // That `db` runs as the user under RLS is proven end to end in ctx.int.test.ts.
    expect(typeof result.data.db).toBe("function")
    expect(featureCode).toHaveBeenCalledTimes(1)
  })

  it("AC-11: a user without a display name still gets a session", async () => {
    const { user, cookies } = await signedIn()
    const result = await resolve(cookies)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.data.userId).toBe(user.id)
      expect(result.data.displayName).toBeUndefined()
    }
  })

  it("AC-11: no cookies returns unauthenticated and no feature code runs", async () => {
    featureCode.mockClear()
    expectUnauthenticated(await resolve([]))
  })

  it("AC-11: an expired access token that cannot be refreshed returns unauthenticated", async () => {
    featureCode.mockClear()
    const { cookies } = await signedIn()
    const expired = mapStoredSession(cookies, (s) => ({
      ...s,
      access_token: withAlteredPayload(s.access_token, {
        exp: Math.floor(Date.now() / 1000) - 3600,
      }),
      refresh_token: "not-a-valid-refresh-token",
      expires_at: Math.floor(Date.now() / 1000) - 3600,
    }))
    expectUnauthenticated(await resolve(expired))
  })

  it("AC-11: a token with an altered signature returns unauthenticated", async () => {
    featureCode.mockClear()
    const { cookies } = await signedIn()
    const tampered = mapStoredSession(cookies, (s) => ({
      ...s,
      access_token: withAlteredSignature(s.access_token),
      refresh_token: "not-a-valid-refresh-token",
    }))
    expectUnauthenticated(await resolve(tampered))
  })

  it("AC-11: a token with an altered payload (another user id) returns unauthenticated", async () => {
    featureCode.mockClear()
    const { cookies } = await signedIn()
    const victim = await createTestUser()
    const tampered = mapStoredSession(cookies, (s) => ({
      ...s,
      access_token: withAlteredPayload(s.access_token, { sub: victim.id }),
      refresh_token: "not-a-valid-refresh-token",
    }))
    expectUnauthenticated(await resolve(tampered))
  })

  it("AC-11: a token forged with another key and a real user id returns unauthenticated", async () => {
    featureCode.mockClear()
    const { user, cookies } = await signedIn()
    const forged = mapStoredSession(cookies, (s) => ({
      ...s,
      access_token: "",
      refresh_token: "not-a-valid-refresh-token",
    }))
    const now = Math.floor(Date.now() / 1000)
    const token = await forgeJwt({
      aud: "authenticated",
      role: "authenticated",
      sub: user.id,
      iat: now,
      exp: now + 3600,
    })
    const withForged = mapStoredSession(forged, (s) => ({
      ...s,
      access_token: token,
      expires_at: now + 3600,
    }))
    expectUnauthenticated(await resolve(withForged))
  })

  it("AC-11: a cookie that is not a session returns unauthenticated instead of throwing", async () => {
    featureCode.mockClear()
    const { cookies } = await signedIn()
    const garbage = [{ name: cookies[0].name, value: "base64-%%%not-json" }]
    expectUnauthenticated(await resolve(garbage))
  })

  it("AC-9: after the Auth server signs the session out, the old access token returns unauthenticated", async () => {
    featureCode.mockClear()
    const { session, cookies } = await signedIn()
    const before = await resolve(cookies)
    expect(before.ok).toBe(true)
    featureCode.mockClear()
    const { apiUrl, publishableKey } = stack()
    const res = await fetch(`${apiUrl}/auth/v1/logout?scope=global`, {
      method: "POST",
      headers: {
        apikey: publishableKey,
        authorization: `Bearer ${session.accessToken}`,
      },
    })
    expect(res.ok).toBe(true)
    expectUnauthenticated(await resolve(cookies))
  })

  it("BR-5: the session carries no role; the role is never read from the token", async () => {
    const { cookies } = await signedIn()
    const result = await resolve(cookies)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.data).not.toHaveProperty("role")
  })
})
