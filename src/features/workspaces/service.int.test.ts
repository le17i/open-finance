/**
 * Integration tests for the workspaces service (ADR-0001, Phase 2), against the
 * local Supabase stack with real users and RLS.
 *
 * Contract assumed from ADR 4.3 (backend implements exactly this):
 * - `session = { userId: string; displayName?: string; db }` where
 *   `db: <T>(fn: (tx: UserTx) => Promise<T>) => Promise<T>` runs `fn` under
 *   `withUserDb({ sub: userId, role: "authenticated" }, fn)`. Services use
 *   `session.db` for every query and never open their own connection.
 * - `createWorkspace(session, input): Promise<Result<{ workspaceId; created }>>`
 *   with error codes `invalid_input` and `workspace_creation_failed` (a throw
 *   inside the transaction maps to the latter, it does not escape).
 * - `getMembership(session): Promise<{ id; workspaceId; role } | null>`.
 * - `getWorkspaceContext(ctx): Promise<WorkspaceContext>` where
 *   `ctx = { ...session, workspaceId, memberId, role }`.
 */
import { afterAll, describe, expect, it } from "vitest"
import { adminSql, closeAll } from "@tests/helpers/sql"
import { createTestUser, type TestUser } from "@tests/helpers/users"
import { withUserDb, type UserTx } from "@/server/db/with-user-db"
import { can } from "./rules"
import { workspaceContextSchema, type Role } from "./schemas"
import {
  createWorkspace,
  getMembership,
  getWorkspaceContext,
  getWorkspaceSettings,
  updateDefaultCurrency,
  type Ctx,
} from "./service"

afterAll(closeAll)

type Db = <T>(fn: (tx: UserTx) => Promise<T>) => Promise<T>
type Session = { userId: string; displayName?: string; db: Db }

function sessionFor(user: TestUser, displayName?: string): Session {
  return {
    userId: user.id,
    displayName,
    db: (fn) => withUserDb({ sub: user.id, role: "authenticated" }, fn),
  }
}

/** Session whose transaction fails after the service work ran, so everything rolls back. */
function failingSession(user: TestUser): Session {
  return {
    userId: user.id,
    db: (fn) =>
      withUserDb({ sub: user.id, role: "authenticated" }, async (tx) => {
        await fn(tx)
        throw new Error("injected failure")
      }),
  }
}

async function workspaceCountFor(userId: string): Promise<number> {
  const rows = await adminSql<{ n: number }[]>`
    select count(*)::int as n from public.workspace_members where user_id = ${userId}`
  return rows[0].n
}

async function seedMembership(
  userId: string,
  name: string,
  role: Role,
  createdAt: string
): Promise<{ workspaceId: string; memberId: string }> {
  const [w] = await adminSql<{ id: string }[]>`
    insert into public.workspaces (name) values (${name}) returning id`
  const [m] = await adminSql<{ id: string }[]>`
    insert into public.workspace_members (workspace_id, user_id, role, created_at)
    values (${w.id}, ${userId}, ${role}, ${createdAt}) returning id`
  return { workspaceId: w.id, memberId: m.id }
}

function unwrap<T>(r: { ok: boolean; data?: T }): T {
  expect(r.ok).toBe(true)
  return r.data as T
}

describe("createWorkspace", () => {
  it("AC-1: a new workspace makes the user its owner", async () => {
    const user = await createTestUser()
    const s = sessionFor(user)
    const data = unwrap(await createWorkspace(s, { name: "Home budget" }))
    expect(data.created).toBe(true)
    const rows = await adminSql`
      select m.role, m.user_id, w.name from public.workspace_members m
      join public.workspaces w on w.id = m.workspace_id
      where m.workspace_id = ${data.workspaceId}`
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      role: "owner",
      user_id: user.id,
      name: "Home budget",
    })
  })

  it("AC-2: no name or email is stored in any public table", async () => {
    const user = await createTestUser({ displayName: "Ada Lovelace" })
    const s = sessionFor(user, "Ada Lovelace")
    unwrap(await createWorkspace(s, { name: "Home budget" }))
    const tables = await adminSql<{ table_name: string }[]>`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'`
    for (const { table_name } of tables) {
      const dump = JSON.stringify(
        await adminSql`select row_to_json(t) as r from ${adminSql(table_name)} t`
      )
      expect(dump).not.toContain(user.email)
      expect(dump).not.toContain("Ada Lovelace")
    }
  })

  it("AC-3: repeating the call returns the same workspace with created=false", async () => {
    const user = await createTestUser()
    const s = sessionFor(user)
    const first = unwrap(await createWorkspace(s, { name: "One" }))
    const second = unwrap(await createWorkspace(s, { name: "Two" }))
    expect(second).toEqual({ workspaceId: first.workspaceId, created: false })
    expect(await workspaceCountFor(user.id)).toBe(1)
  })

  it("AC-3: a failure inside the transaction rolls back and a retry leaves one workspace", async () => {
    const user = await createTestUser()
    // Unique per run so rows left by earlier runs never affect the global count.
    const name = `Once ${user.id}`.slice(0, 80)
    const failed = await createWorkspace(failingSession(user), { name })
    expect(failed).toMatchObject({
      ok: false,
      error: { code: "workspace_creation_failed" },
    })
    expect(await workspaceCountFor(user.id)).toBe(0)
    const retry = unwrap(await createWorkspace(sessionFor(user), { name }))
    expect(retry.created).toBe(true)
    expect(await workspaceCountFor(user.id)).toBe(1)
    const all = await adminSql<{ n: number }[]>`
      select count(*)::int as n from public.workspaces where name = ${name}`
    expect(all[0].n).toBe(1)
  })

  it("AC-4: parallel calls create a single workspace", async () => {
    const user = await createTestUser()
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        createWorkspace(sessionFor(user), { name: "Parallel" })
      )
    )
    const data = results.map((r) => unwrap(r))
    expect(data.filter((d) => d.created)).toHaveLength(1)
    expect(new Set(data.map((d) => d.workspaceId)).size).toBe(1)
    expect(await workspaceCountFor(user.id)).toBe(1)
  })

  it("AC-1: invalid input returns invalid_input and creates nothing (empty, blank, too long, extra keys, wrong type)", async () => {
    const user = await createTestUser()
    const s = sessionFor(user)
    const bad: unknown[] = [
      { name: "" },
      { name: "   " },
      { name: "a".repeat(81) },
      { name: "ok", role: "owner" },
      { name: "ok", workspaceId: "00000000-0000-4000-8000-000000000000" },
      { name: "ok", userId: user.id },
      { name: 42 },
      {},
      null,
    ]
    for (const input of bad) {
      const r = await createWorkspace(s, input as { name: string })
      expect(r).toMatchObject({ ok: false, error: { code: "invalid_input" } })
    }
    expect(await workspaceCountFor(user.id)).toBe(0)
  })

  it("AC-1: a hostile name (html) is stored verbatim as data, never interpreted", async () => {
    const user = await createTestUser()
    const name = `<img src=x onerror=alert(1)>'; drop table workspaces;--`
    const data = unwrap(await createWorkspace(sessionFor(user), { name }))
    const rows = await adminSql`
      select name from public.workspaces where id = ${data.workspaceId}`
    expect(rows[0].name).toBe(name)
    const still = await adminSql`select 1 from public.workspaces limit 1`
    expect(still.length).toBeGreaterThan(0)
  })
})

async function currencyOf(workspaceId: string): Promise<string> {
  const [row] = await adminSql<{ c: string }[]>`
    select default_currency::text as c from public.workspaces where id = ${workspaceId}`
  return row.c
}

describe("createWorkspace with a default currency (ADR-0003)", () => {
  it("AC-1: createWorkspace with USD creates the workspace with USD", async () => {
    const user = await createTestUser()
    const data = unwrap(
      await createWorkspace(sessionFor(user), {
        name: "Dollar home",
        currency: "USD",
      })
    )
    expect(data.created).toBe(true)
    expect(await currencyOf(data.workspaceId)).toBe("USD")
  })

  it("AC-1: JPY, a currency without minor digits, is stored as is", async () => {
    const user = await createTestUser()
    const data = unwrap(
      await createWorkspace(sessionFor(user), { name: "Yen", currency: "JPY" })
    )
    expect(await currencyOf(data.workspaceId)).toBe("JPY")
  })

  it("AC-2: createWorkspace without currency creates it with BRL", async () => {
    const user = await createTestUser()
    const data = unwrap(
      await createWorkspace(sessionFor(user), { name: "No currency" })
    )
    expect(data.created).toBe(true)
    expect(await currencyOf(data.workspaceId)).toBe("BRL")
  })

  it.each([["XYZ"], ["usd"], [""], [null]])(
    "AC-3: the unsupported currency %j returns invalid_input and no workspace exists",
    async (currency) => {
      const user = await createTestUser()
      const result = await createWorkspace(sessionFor(user), {
        name: "Bad currency",
        currency,
      })
      expect(result).toMatchObject({
        ok: false,
        error: { code: "invalid_input" },
      })
      expect(await workspaceCountFor(user.id)).toBe(0)
    }
  )

  it("AC-4: a repeated creation with BRL after USD keeps one workspace with USD", async () => {
    const user = await createTestUser()
    const s = sessionFor(user)
    const first = unwrap(
      await createWorkspace(s, { name: "First", currency: "USD" })
    )
    const second = unwrap(
      await createWorkspace(s, { name: "Second", currency: "BRL" })
    )
    expect(second).toEqual({ workspaceId: first.workspaceId, created: false })
    expect(await workspaceCountFor(user.id)).toBe(1)
    expect(await currencyOf(first.workspaceId)).toBe("USD")
  })

  it("AC-4: parallel creations with different currencies leave one workspace with the winner's currency", async () => {
    const user = await createTestUser()
    const currencies = ["USD", "BRL", "EUR", "JPY", "GBP"] as const
    const results = await Promise.all(
      currencies.map((currency) =>
        createWorkspace(sessionFor(user), { name: "Parallel", currency })
      )
    )
    const data = results.map((r) => unwrap(r))
    const winner = data.findIndex((d) => d.created)
    expect(data.filter((d) => d.created)).toHaveLength(1)
    expect(new Set(data.map((d) => d.workspaceId)).size).toBe(1)
    expect(await workspaceCountFor(user.id)).toBe(1)
    expect(await currencyOf(data[winner].workspaceId)).toBe(currencies[winner])
  })
})

describe("getWorkspaceSettings", () => {
  it.each([["owner"], ["admin"], ["viewer"]] as const)(
    "AC-10: a %s reads the workspace default currency",
    async (role) => {
      const user = await createTestUser()
      const seeded = await seedMembership(
        user.id,
        `Settings ${role}`,
        role,
        "2026-01-01T00:00:00Z"
      )
      await adminSql`
        update public.workspaces set default_currency = 'EUR'
        where id = ${seeded.workspaceId}`
      const settings = await getWorkspaceSettings({
        ...sessionFor(user),
        ...seeded,
        role,
        defaultCurrency: "BRL",
      })
      // Read from the database, not from the (possibly older) ctx.
      expect(settings).toEqual({ defaultCurrency: "EUR" })
    }
  )

  it("BR-6: reads only ctx.workspaceId, never another workspace", async () => {
    const a = await createTestUser()
    const b = await createTestUser()
    const own = unwrap(
      await createWorkspace(sessionFor(a), { name: "A", currency: "GBP" })
    )
    const foreign = unwrap(
      await createWorkspace(sessionFor(b), { name: "B", currency: "JPY" })
    )
    const m = await getMembership(sessionFor(a))
    if (!m) throw new Error("membership expected")
    expect(m.workspaceId).toBe(own.workspaceId)
    // A forged ctx with B's workspace id reaches nothing through RLS.
    const outcome = await getWorkspaceSettings({
      ...sessionFor(a),
      workspaceId: foreign.workspaceId,
      memberId: m.id,
      role: "owner",
      defaultCurrency: "GBP",
    }).then(
      (v) => JSON.stringify(v),
      (e: unknown) => String(e)
    )
    expect(outcome).not.toContain("JPY")
  })
})

describe("updateDefaultCurrency (ADR-0003, Phase 2)", () => {
  /** A member with the role in a fresh workspace (or in the given one), as a Ctx. */
  async function memberCtx(role: Role, workspaceId?: string): Promise<Ctx> {
    const user = await createTestUser()
    let wid = workspaceId
    if (!wid) {
      const [w] = await adminSql<{ id: string }[]>`
        insert into public.workspaces (name) values ('Currency change') returning id`
      wid = w.id
    }
    const [m] = await adminSql<{ id: string }[]>`
      insert into public.workspace_members (workspace_id, user_id, role)
      values (${wid}, ${user.id}, ${role}) returning id`
    return {
      ...sessionFor(user),
      workspaceId: wid,
      memberId: m.id,
      role,
      defaultCurrency: "BRL",
    }
  }

  /** The row version: any UPDATE, even a same-value one, writes a new version and changes it. */
  async function rowVersionOf(workspaceId: string): Promise<string> {
    const [row] = await adminSql<{ t: string }[]>`
      select xmin::text as t from public.workspaces where id = ${workspaceId}`
    return row.t
  }

  it.each([["owner"], ["admin"]] as const)(
    "AC-5, AC-6: the %s changes BRL to USD",
    async (role) => {
      const ctx = await memberCtx(role)
      const result = await updateDefaultCurrency(ctx, { currency: "USD" })
      expect(result).toEqual({ ok: true, data: { defaultCurrency: "USD" } })
      expect(await currencyOf(ctx.workspaceId)).toBe("USD")
    }
  )

  it("AC-9: a viewer gets forbidden and the currency stays BRL", async () => {
    const ctx = await memberCtx("viewer")
    const result = await updateDefaultCurrency(ctx, { currency: "USD" })
    expect(result).toMatchObject({ ok: false, error: { code: "forbidden" } })
    expect(await currencyOf(ctx.workspaceId)).toBe("BRL")
  })

  it.each([
    [{ currency: "XYZ" }],
    [{ currency: "usd" }],
    [{}],
    [null],
    [{ currency: "USD", workspaceId: "5b1c1d3e-6d2f-4b8e-9f27-0c1a2b3c4d5e" }],
  ])(
    "AC-8: the input %j returns invalid_input and the currency stays BRL",
    async (input) => {
      const ctx = await memberCtx("owner")
      const result = await updateDefaultCurrency(ctx, input)
      expect(result).toMatchObject({
        ok: false,
        error: { code: "invalid_input" },
      })
      expect(await currencyOf(ctx.workspaceId)).toBe("BRL")
    }
  )

  it("AC-10: a viewer reads the currency the owner set", async () => {
    const owner = await memberCtx("owner")
    const viewer = await memberCtx("viewer", owner.workspaceId)
    expect((await updateDefaultCurrency(owner, { currency: "EUR" })).ok).toBe(
      true
    )
    expect(await getWorkspaceSettings(viewer)).toEqual({
      defaultCurrency: "EUR",
    })
  })

  it("BR-4: setting the same currency succeeds and changes nothing", async () => {
    const ctx = await memberCtx("owner")
    const before = await rowVersionOf(ctx.workspaceId)
    const result = await updateDefaultCurrency(ctx, { currency: "BRL" })
    expect(result).toEqual({ ok: true, data: { defaultCurrency: "BRL" } })
    expect(await rowVersionOf(ctx.workspaceId)).toBe(before)
  })

  it("BR-4: concurrent changes all succeed and leave one supported currency", async () => {
    const owner = await memberCtx("owner")
    const admin = await memberCtx("admin", owner.workspaceId)
    const currencies = ["USD", "EUR", "JPY", "GBP", "CAD", "AUD"] as const
    const results = await Promise.all(
      currencies.map((currency, i) =>
        updateDefaultCurrency(i % 2 ? admin : owner, { currency })
      )
    )
    expect(results.every((r) => r.ok)).toBe(true)
    expect(currencies).toContain(await currencyOf(owner.workspaceId))
  })

  it("BR-6: a forged ctx with another workspace's id changes nothing there (RLS)", async () => {
    const mine = await memberCtx("owner")
    const theirs = await memberCtx("owner")
    const forged: Ctx = { ...mine, workspaceId: theirs.workspaceId }
    const result = await updateDefaultCurrency(forged, { currency: "JPY" })
    expect(result.ok).toBe(false)
    expect(await currencyOf(theirs.workspaceId)).toBe("BRL")
    expect(await currencyOf(mine.workspaceId)).toBe("BRL")
  })

  it("BR-5: a role changed in the database to viewer is still blocked by RLS when ctx says owner", async () => {
    const owner = await memberCtx("owner")
    // Keep an owner (BR-1 of SPEC-001), then demote the ctx's member.
    await memberCtx("owner", owner.workspaceId)
    await adminSql`
      update public.workspace_members set role = 'viewer' where id = ${owner.memberId}`
    const result = await updateDefaultCurrency(owner, { currency: "USD" })
    expect(result).toMatchObject({ ok: false, error: { code: "forbidden" } })
    expect(await currencyOf(owner.workspaceId)).toBe("BRL")
  })
})

describe("getMembership", () => {
  it("AC-6: returns null for a user with no workspace and creates nothing", async () => {
    const user = await createTestUser()
    const s = sessionFor(user)
    expect(await getMembership(s)).toBeNull()
    expect(await getMembership(s)).toBeNull()
    expect(await workspaceCountFor(user.id)).toBe(0)
  })

  it("AC-1: returns the membership (id, workspaceId, owner role) after creation", async () => {
    const user = await createTestUser()
    const s = sessionFor(user)
    const { workspaceId } = unwrap(await createWorkspace(s, { name: "Mine" }))
    const m = await getMembership(s)
    expect(m).toMatchObject({ workspaceId, role: "owner" })
    const [row] = await adminSql`
      select id from public.workspace_members where user_id = ${user.id}`
    expect(m?.id).toBe(row.id)
  })

  it("BR-3: with two memberships the oldest is used", async () => {
    const user = await createTestUser()
    // Inserted newest first so insertion order cannot explain the result.
    await seedMembership(user.id, "Newer", "admin", "2026-06-01T00:00:00Z")
    const oldest = await seedMembership(
      user.id,
      "Older",
      "viewer",
      "2026-01-01T00:00:00Z"
    )
    const s = sessionFor(user)
    const m = await getMembership(s)
    expect(m).toMatchObject({
      id: oldest.memberId,
      workspaceId: oldest.workspaceId,
      role: "viewer",
    })
    const again = unwrap(await createWorkspace(s, { name: "Third" }))
    expect(again).toEqual({ workspaceId: oldest.workspaceId, created: false })
  })

  it("AC-14: never returns another user's membership", async () => {
    const a = await createTestUser()
    const b = await createTestUser()
    unwrap(await createWorkspace(sessionFor(a), { name: "A space" }))
    const bData = unwrap(
      await createWorkspace(sessionFor(b), { name: "B space" })
    )
    const m = await getMembership(sessionFor(a))
    expect(m?.workspaceId).not.toBe(bData.workspaceId)
  })

  it("AC-15: changing the Auth email keeps the same membership", async () => {
    const user = await createTestUser()
    const s = sessionFor(user)
    unwrap(await createWorkspace(s, { name: "Stable" }))
    const before = await getMembership(s)
    await adminSql`
      update auth.users set email = ${`changed-${user.email}`} where id = ${user.id}`
    const after = await getMembership(s)
    expect(after).not.toBeNull()
    expect(after).toEqual(before)
    expect(await workspaceCountFor(user.id)).toBe(1)
  })
})

describe("getWorkspaceContext", () => {
  async function ctxFor(user: TestUser, name: string) {
    const s = sessionFor(user)
    unwrap(await createWorkspace(s, { name }))
    const m = await getMembership(s)
    if (!m) throw new Error("membership expected")
    return {
      ...s,
      workspaceId: m.workspaceId,
      memberId: m.id,
      role: m.role,
      defaultCurrency: "BRL" as const,
    }
  }

  it("AC-1: returns workspace name, member id, role and permissions per workspaceContextSchema", async () => {
    const user = await createTestUser()
    const ctx = await ctxFor(user, "Context space")
    const result = await getWorkspaceContext(ctx)
    expect(workspaceContextSchema.parse(result)).toEqual(result)
    expect(result).toMatchObject({
      workspaceId: ctx.workspaceId,
      workspaceName: "Context space",
      memberId: ctx.memberId,
      role: "owner",
    })
    const { permissionSchema } = await import("./schemas")
    const expected = permissionSchema.options.filter((p) => can("owner", p))
    expect([...result.permissions].sort()).toEqual([...expected].sort())
  })

  it("AC-13: permissions follow the member's role (viewer gets no manage permissions)", async () => {
    const user = await createTestUser()
    const seeded = await seedMembership(
      user.id,
      "Viewer space",
      "viewer",
      "2026-01-01T00:00:00Z"
    )
    const result = await getWorkspaceContext({
      ...sessionFor(user),
      ...seeded,
      role: "viewer",
      defaultCurrency: "BRL",
    })
    expect(result.role).toBe("viewer")
    expect(result.permissions).toContain("workspace:read")
    expect(result.permissions).not.toContain("workspace:manage")
    expect(result.permissions).not.toContain("members:manage")
  })

  it("AC-14: never returns another workspace's data even if its id is passed", async () => {
    const a = await createTestUser()
    const b = await createTestUser()
    const ctxA = await ctxFor(a, "Alpha private")
    const ctxB = await ctxFor(b, "Bravo private")
    // Forged ctx: A's session with B's workspace and member ids.
    const outcome = await getWorkspaceContext({
      ...ctxA,
      workspaceId: ctxB.workspaceId,
      memberId: ctxB.memberId,
    }).then(
      (v) => JSON.stringify(v),
      (e: unknown) => String(e)
    )
    expect(outcome).not.toContain("Bravo private")
    expect(outcome).not.toContain(ctxB.workspaceId)
    expect(outcome).not.toContain(ctxB.memberId)
  })
})
