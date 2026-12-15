/**
 * Integration tests for the bearer source of `getSession` (ADR-0001, Phase 4,
 * section 4.4), against the local Supabase stack with a real OAuth client flow.
 *
 * Contract backend must follow:
 * - `getSession({ bearerToken })` (the `BearerSource` of `SessionSource`), same
 *   `Result<AuthSession>` as the cookie source. The token goes to Auth through
 *   `getUser(token)` (live check: honors sign-out and revoked grants, T-20).
 *   Then the verified claims must carry `client_id` (an OAuth client token);
 *   the id is returned as `session.clientId`.
 * - A web session token has no `client_id` claim and is rejected (T-18).
 * - The cookie source rejects an OAuth client token too: a client token replayed
 *   on web actions is `unauthenticated` (T-18).
 * - Anything wrong is `err("unauthenticated", ...)`; it never throws.
 */
import { afterAll, describe, expect, it, vi } from "vitest"
import {
  clientWithCookies,
  cookiesFor,
  forgeJwt,
  withAlteredPayload,
  withAlteredSignature,
} from "@tests/helpers/cookie-client"
import {
  claimsOf,
  connectOAuthClient,
  revokeGrant,
  signOutOnServer,
} from "@tests/helpers/oauth-client"
import { closeAll } from "@tests/helpers/sql"
import { createTestUser, signInTestUser } from "@tests/helpers/users"
import { getSession } from "@/server/auth"

afterAll(closeAll)

/** Stands in for any feature code behind an entry point: it must never run for a rejected token. */
const featureCode = vi.fn()

async function viaBearer(bearerToken: string) {
  const result = await getSession({ bearerToken })
  if (result.ok) featureCode(result.data)
  return result
}

function expectUnauthenticated(result: Awaited<ReturnType<typeof viaBearer>>) {
  expect(result.ok).toBe(false)
  if (!result.ok) expect(result.error.code).toBe("unauthenticated")
  expect(featureCode).not.toHaveBeenCalled()
}

describe("getSession with a bearer token", () => {
  it("AC-16: an OAuth client token returns the same user, the client id and a db function", async () => {
    featureCode.mockClear()
    const user = await createTestUser({ displayName: "Ana Souza" })
    const grant = await connectOAuthClient(user)
    const result = await viaBearer(grant.accessToken)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.userId).toBe(user.id)
    expect(result.data.clientId).toBe(grant.clientId)
    expect(result.data.displayName).toBe("Ana Souza")
    expect(typeof result.data.db).toBe("function")
  })

  it("AC-16: the web cookie source returns no client id", async () => {
    const user = await createTestUser()
    const cookies = await cookiesFor(await signInTestUser(user))
    const result = await getSession({ supabase: clientWithCookies(cookies) })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.data.clientId).toBeUndefined()
  })

  it("T-18: a web session token is rejected as a bearer token", async () => {
    featureCode.mockClear()
    const session = await signInTestUser(await createTestUser())
    expect(claimsOf(session.accessToken)).not.toHaveProperty("client_id")
    expectUnauthenticated(await viaBearer(session.accessToken))
  })

  it("T-18: an OAuth client token put in the web cookies is rejected by the cookie source", async () => {
    featureCode.mockClear()
    const user = await createTestUser()
    const grant = await connectOAuthClient(user)
    const cookies = await cookiesFor({
      accessToken: grant.accessToken,
      refreshToken: grant.refreshToken,
      user,
    })
    const result = await getSession({ supabase: clientWithCookies(cookies) })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe("unauthenticated")
  })

  it.each([
    ["an empty token", ""],
    ["text that is not a JWT", "not-a-token"],
    ["a JWT with three garbage parts", "aaa.bbb.ccc"],
  ])("AC-17: %s returns unauthenticated", async (_label, token) => {
    featureCode.mockClear()
    expectUnauthenticated(await viaBearer(token))
  })

  it("AC-17: an OAuth token with an altered signature returns unauthenticated", async () => {
    featureCode.mockClear()
    const grant = await connectOAuthClient(await createTestUser())
    expectUnauthenticated(
      await viaBearer(withAlteredSignature(grant.accessToken))
    )
  })

  it("AC-17: an OAuth token with another user id in the payload returns unauthenticated", async () => {
    featureCode.mockClear()
    const grant = await connectOAuthClient(await createTestUser())
    const victim = await createTestUser()
    expectUnauthenticated(
      await viaBearer(withAlteredPayload(grant.accessToken, { sub: victim.id }))
    )
  })

  it("T-18: a web token with a client_id claim added by hand returns unauthenticated", async () => {
    featureCode.mockClear()
    const session = await signInTestUser(await createTestUser())
    expectUnauthenticated(
      await viaBearer(
        withAlteredPayload(session.accessToken, { client_id: "forged-client" })
      )
    )
  })

  it("AC-17: a token forged with another key, a real user id and a client_id returns unauthenticated", async () => {
    featureCode.mockClear()
    const user = await createTestUser()
    const now = Math.floor(Date.now() / 1000)
    const token = await forgeJwt({
      aud: "authenticated",
      role: "authenticated",
      sub: user.id,
      client_id: "forged-client",
      iat: now,
      exp: now + 3600,
    })
    expectUnauthenticated(await viaBearer(token))
  })

  it("T-20: after the user signs out everywhere, the OAuth token returns unauthenticated", async () => {
    featureCode.mockClear()
    const grant = await connectOAuthClient(await createTestUser())
    expect((await viaBearer(grant.accessToken)).ok).toBe(true)
    featureCode.mockClear()
    await signOutOnServer(grant.session, "global")
    expectUnauthenticated(await viaBearer(grant.accessToken))
  })

  it("T-20: after the grant is revoked, the OAuth token returns unauthenticated", async () => {
    featureCode.mockClear()
    const grant = await connectOAuthClient(await createTestUser())
    expect((await viaBearer(grant.accessToken)).ok).toBe(true)
    featureCode.mockClear()
    await revokeGrant(grant.session, grant.clientId)
    expectUnauthenticated(await viaBearer(grant.accessToken))
  })

  it("T-20: revoking one client's grant leaves another client's token valid", async () => {
    featureCode.mockClear()
    const user = await createTestUser()
    const session = await signInTestUser(user)
    const first = await connectOAuthClient(user, { session })
    const second = await connectOAuthClient(user, { session })
    await revokeGrant(session, first.clientId)
    expectUnauthenticated(await viaBearer(first.accessToken))
    const still = await viaBearer(second.accessToken)
    expect(still.ok).toBe(true)
  })
})
