import { afterAll, describe, expect, it } from "vitest"
import {
  claimsOf,
  connectOAuthClient,
  decideConsent,
  registerOAuthClient,
  startAuthorization,
} from "./oauth-client"
import { closeAll, adminSql } from "./sql"
import { stack } from "./supabase-env"
import { createTestUser, signInTestUser } from "./users"

afterAll(closeAll)

describe("test helpers", () => {
  it("Phase0: createTestUser creates a row in auth.users with a unique email", async () => {
    const a = await createTestUser({ displayName: "Ada" })
    const b = await createTestUser()
    expect(a.email).not.toBe(b.email)
    const rows =
      await adminSql`select id, email from auth.users where id = ${a.id}`
    expect(rows).toHaveLength(1)
    expect(rows[0].email).toBe(a.email)
  })

  it("Phase0: signInTestUser returns a session the Auth API accepts", async () => {
    const user = await createTestUser()
    const session = await signInTestUser(user)
    const res = await fetch(`${stack().apiUrl}/auth/v1/user`, {
      headers: {
        apikey: stack().publishableKey,
        authorization: `Bearer ${session.accessToken}`,
      },
    })
    expect(res.status).toBe(200)
    expect((await res.json()).id).toBe(user.id)
    expect(session.refreshToken).toBeTruthy()
    expect(session.user).toEqual(user)
  })
})

describe("oauth client helper", () => {
  it("Phase4: the simulated client ends with a token for the consenting user, marked with its client id", async () => {
    const user = await createTestUser()
    const grant = await connectOAuthClient(user)
    const claims = claimsOf(grant.accessToken)
    expect(claims.sub).toBe(user.id)
    expect(claims.client_id).toBe(grant.clientId)
    expect(claimsOf(grant.session.accessToken)).not.toHaveProperty("client_id")
  })

  it("Phase4: denying consent returns an error to the client and no code", async () => {
    const user = await createTestUser()
    const session = await signInTestUser(user)
    const started = await startAuthorization(await registerOAuthClient())
    const redirect = await decideConsent(
      session,
      started.authorizationId,
      "deny"
    )
    expect(redirect.searchParams.get("code")).toBeNull()
    expect(redirect.searchParams.get("error")).toBe("access_denied")
  })
})
