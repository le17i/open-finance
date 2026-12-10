import { afterAll, describe, expect, it } from "vitest"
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
