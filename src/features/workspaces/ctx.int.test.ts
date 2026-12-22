/**
 * Integration tests for `getCtx` (ADR-0001, Phase 3), against the local
 * Supabase stack with real users and RLS.
 *
 * Contract backend must follow:
 * - `getCtx(session): Promise<Result<Ctx>>`, exported by the `workspaces`
 *   public door. `session` is what `getSession` returns. `Ctx` is
 *   `{ ...session, workspaceId, memberId, role }`.
 * - The membership and the role are read from the database (under RLS, through
 *   `session.db`) on every call (BR-5). Nothing else on `session` is trusted for
 *   them: extra keys such as `workspaceId` or `role` are overwritten (AC-10).
 * - No membership: `err("no_membership", ...)`.
 */
import { afterAll, describe, expect, it } from "vitest"
import { clientWithCookies, cookiesFor } from "@tests/helpers/cookie-client"
import { adminSql, closeAll } from "@tests/helpers/sql"
import { stack } from "@tests/helpers/supabase-env"
import {
  createTestUser,
  signInTestUser,
  type TestUser,
} from "@tests/helpers/users"
import { getSession } from "@/server/auth"
import { withUserDb } from "@/server/db/with-user-db"
import { requirePermission } from "./rules"
import type { Role } from "./schemas"
import { getCtx, type Session } from "./service"

afterAll(closeAll)

function sessionFor(user: TestUser, displayName?: string): Session {
  return {
    userId: user.id,
    displayName,
    db: (fn) => withUserDb({ sub: user.id, role: "authenticated" }, fn),
  }
}

async function seedMembership(
  userId: string,
  role: Role,
  workspaceId?: string
): Promise<{ workspaceId: string; memberId: string }> {
  let wid = workspaceId
  if (!wid) {
    const [w] = await adminSql<{ id: string }[]>`
      insert into public.workspaces (name) values ('Ctx test') returning id`
    wid = w.id
  }
  const [m] = await adminSql<{ id: string }[]>`
    insert into public.workspace_members (workspace_id, user_id, role)
    values (${wid}, ${userId}, ${role}) returning id`
  return { workspaceId: wid, memberId: m.id }
}

function unwrap<T>(r: { ok: boolean; data?: T }): T {
  expect(r.ok).toBe(true)
  return r.data as T
}

describe("getCtx", () => {
  it("AC-10: Ctx comes from the session and the database; hostile workspaceId and role in the input are ignored", async () => {
    const a = await createTestUser()
    const b = await createTestUser()
    const own = await seedMembership(b.id, "viewer")
    const foreign = await seedMembership(a.id, "owner")

    const hostile = {
      ...sessionFor(b),
      workspaceId: foreign.workspaceId,
      memberId: foreign.memberId,
      role: "owner",
      userId: b.id,
    } as unknown as Session
    const ctx = unwrap(await getCtx(hostile))

    expect(ctx.userId).toBe(b.id)
    expect(ctx.workspaceId).toBe(own.workspaceId)
    expect(ctx.memberId).toBe(own.memberId)
    expect(ctx.role).toBe("viewer")
  })

  it("AC-11: a real getSession session reaches its own membership through RLS (db runs as the user)", async () => {
    const user = await createTestUser()
    const seeded = await seedMembership(user.id, "admin")
    const cookies = await cookiesFor(await signInTestUser(user))
    const session = await getSession({ supabase: clientWithCookies(cookies) })
    expect(session.ok).toBe(true)
    if (!session.ok) return
    const ctx = unwrap(await getCtx(session.data))
    expect(ctx.userId).toBe(user.id)
    expect(ctx.workspaceId).toBe(seeded.workspaceId)
    expect(ctx.memberId).toBe(seeded.memberId)
    expect(ctx.role).toBe("admin")
  })

  it("AC-10: a session of user B never yields user A's workspace", async () => {
    const a = await createTestUser()
    const b = await createTestUser()
    const aMembership = await seedMembership(a.id, "owner")
    const result = await getCtx(sessionFor(b))
    expect(result.ok).toBe(false)
    if (result.ok)
      expect(result.data.workspaceId).not.toBe(aMembership.workspaceId)
  })

  it.each([["USD"], ["BRL"], ["JPY"]])(
    "AC-11: getCtx includes the workspace default currency (%s)",
    async (currency) => {
      const user = await createTestUser()
      const seeded = await seedMembership(user.id, "viewer")
      await adminSql`
        update public.workspaces set default_currency = ${currency}
        where id = ${seeded.workspaceId}`
      const ctx = unwrap(await getCtx(sessionFor(user)))
      expect(ctx.workspaceId).toBe(seeded.workspaceId)
      expect(ctx.defaultCurrency).toBe(currency)
    }
  )

  it("AC-11: a hostile defaultCurrency on the session is overwritten by the database value", async () => {
    const user = await createTestUser()
    await seedMembership(user.id, "owner")
    const hostile = {
      ...sessionFor(user),
      defaultCurrency: "XYZ",
    } as unknown as Session
    const ctx = unwrap(await getCtx(hostile))
    expect(ctx.defaultCurrency).toBe("BRL")
  })

  it("AC-12: a user with no workspace gets no_membership from getCtx while getSession still succeeds", async () => {
    const user = await createTestUser()
    const cookies = await cookiesFor(await signInTestUser(user))
    const session = await getSession({ supabase: clientWithCookies(cookies) })
    expect(session.ok).toBe(true)
    if (!session.ok) return

    const ctx = await getCtx(session.data)
    expect(ctx.ok).toBe(false)
    if (!ctx.ok) expect(ctx.error.code).toBe("no_membership")

    // Nothing was created on the way.
    const [{ n }] = await adminSql<{ n: number }[]>`
      select count(*)::int as n from public.workspace_members where user_id = ${user.id}`
    expect(n).toBe(0)
  })

  it("AC-13: forbidden, unauthenticated and no_membership are three different codes", async () => {
    const user = await createTestUser()
    await seedMembership(user.id, "viewer")
    const ctx = unwrap(await getCtx(sessionFor(user)))
    const denied = requirePermission(ctx.role, "workspace:manage")

    const anonymous = await getSession({ supabase: clientWithCookies([]) })

    const stranger = await createTestUser()
    const none = await getCtx(sessionFor(stranger))

    const codes = [denied, anonymous, none].map((r) =>
      r.ok ? "ok" : r.error.code
    )
    expect(codes).toEqual(["forbidden", "unauthenticated", "no_membership"])
    expect(new Set(codes).size).toBe(3)
  })

  it("BR-5: changing the role in the database changes the next request's Ctx", async () => {
    const user = await createTestUser()
    const seeded = await seedMembership(user.id, "owner")
    const session = sessionFor(user)

    expect(unwrap(await getCtx(session)).role).toBe("owner")

    // Another owner exists, so demoting is allowed (BR-1).
    const other = await createTestUser()
    await seedMembership(other.id, "owner", seeded.workspaceId)
    await adminSql`
      update public.workspace_members set role = 'viewer' where id = ${seeded.memberId}`

    // The same session object, a new request: the role is read again.
    expect(unwrap(await getCtx(session)).role).toBe("viewer")
  })

  it("BR-5: removing the membership turns the next getCtx into no_membership", async () => {
    const user = await createTestUser()
    const seeded = await seedMembership(user.id, "viewer")
    const session = sessionFor(user)
    expect((await getCtx(session)).ok).toBe(true)

    await seedMembership(
      (await createTestUser()).id,
      "owner",
      seeded.workspaceId
    )
    await adminSql`delete from public.workspace_members where id = ${seeded.memberId}`

    const after = await getCtx(session)
    expect(after.ok).toBe(false)
    if (!after.ok) expect(after.error.code).toBe("no_membership")
  })

  it("BR-7: a forged user_metadata role does not change the role", async () => {
    const user = await createTestUser()
    await seedMembership(user.id, "viewer")
    const { apiUrl, secretKey } = stack()
    const res = await fetch(`${apiUrl}/auth/v1/admin/users/${user.id}`, {
      method: "PUT",
      headers: {
        apikey: secretKey,
        authorization: `Bearer ${secretKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        user_metadata: { role: "owner", workspace_role: "owner" },
        app_metadata: {},
      }),
    })
    expect(res.ok).toBe(true)

    // A fresh token now carries the forged metadata.
    const cookies = await cookiesFor(await signInTestUser(user))
    const session = await getSession({ supabase: clientWithCookies(cookies) })
    expect(session.ok).toBe(true)
    if (!session.ok) return
    const ctx = unwrap(await getCtx(session.data))
    expect(ctx.role).toBe("viewer")
    expect(requirePermission(ctx.role, "workspace:manage").ok).toBe(false)
  })
})
