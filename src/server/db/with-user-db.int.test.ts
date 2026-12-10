import { sql } from "drizzle-orm"
import { randomUUID } from "node:crypto"
import { ZodError } from "zod"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { adminSql, closeAll } from "@tests/helpers/sql"
import { withUserDb, type UserClaims } from "./with-user-db"

const SCRATCH = "qa_with_user_db_scratch"

const claimsFor = (sub = randomUUID()): UserClaims => ({
  sub,
  role: "authenticated",
})

beforeAll(async () => {
  await adminSql.unsafe(`drop table if exists public.${SCRATCH}`)
  await adminSql.unsafe(`create table public.${SCRATCH} (id int primary key)`)
  await adminSql.unsafe(`grant all on public.${SCRATCH} to authenticated`)
})

afterAll(async () => {
  await adminSql.unsafe(`drop table if exists public.${SCRATCH}`)
  await closeAll()
})

describe("withUserDb", () => {
  it("BR-2: auth.uid() is the verified user id inside the call", async () => {
    const claims = claimsFor()
    const rows = await withUserDb(claims, (tx) =>
      tx.execute(sql`select auth.uid() as uid`)
    )
    expect(rows[0].uid).toBe(claims.sub)
  })

  it("BR-2: the transaction runs as the authenticated role", async () => {
    const rows = await withUserDb(claimsFor(), (tx) =>
      tx.execute(sql`select current_user as role`)
    )
    expect(rows[0].role).toBe("authenticated")
  })

  it("BR-2: returns the value produced by fn", async () => {
    await expect(withUserDb(claimsFor(), async () => 42)).resolves.toBe(42)
  })

  it("BR-2: claims do not outlive the transaction", async () => {
    await withUserDb(claimsFor(), (tx) => tx.execute(sql`select 1`))
    // Repeat so a pooled connection that ran withUserDb is likely reused.
    for (let i = 0; i < 5; i++) {
      const [row] = await adminSql`
        select auth.uid() as uid, current_user as role,
               nullif(current_setting('request.jwt.claims', true), '') as claims`
      expect(row.uid).toBeNull()
      expect(row.role).toBe("postgres")
      expect(row.claims).toBeNull()
    }
  })

  it("BR-2: concurrent calls with different users never see each other's uid", async () => {
    const a = claimsFor()
    const b = claimsFor()
    const read = (c: UserClaims, ms: number) =>
      withUserDb(c, async (tx) => {
        await tx.execute(sql`select pg_sleep(${ms})`)
        const rows = await tx.execute(sql`select auth.uid() as uid`)
        return rows[0].uid
      })
    const [ra, rb] = await Promise.all([read(a, 0.3), read(b, 0.1)])
    expect(ra).toBe(a.sub)
    expect(rb).toBe(b.sub)
  })

  it("BR-2: a throwing fn rolls back its writes and rethrows the same error", async () => {
    const boom = new Error("boom")
    await expect(
      withUserDb(claimsFor(), async (tx) => {
        await tx.execute(sql.raw(`insert into public.${SCRATCH} values (1)`))
        throw boom
      })
    ).rejects.toBe(boom)
    const rows = await adminSql.unsafe(`select * from public.${SCRATCH}`)
    expect(rows).toHaveLength(0)
  })

  it("BR-2: a successful fn commits its writes", async () => {
    await withUserDb(claimsFor(), (tx) =>
      tx.execute(sql.raw(`insert into public.${SCRATCH} values (2)`))
    )
    const rows = await adminSql.unsafe(`select id from public.${SCRATCH}`)
    expect(rows.map((r) => r.id)).toContain(2)
  })

  it.each([
    ["non-uuid sub", { sub: "not-a-uuid", role: "authenticated" }],
    ["empty sub", { sub: "", role: "authenticated" }],
    ["missing sub", { role: "authenticated" }],
    ["service_role", { sub: randomUUID(), role: "service_role" }],
    ["postgres role", { sub: randomUUID(), role: "postgres" }],
    ["anon role", { sub: randomUUID(), role: "anon" }],
    ["missing role", { sub: randomUUID() }],
  ])(
    "BR-2: invalid claims (%s) are rejected before fn or any SQL runs",
    async (_n, bad) => {
      const fn = vi.fn(async () => "ran")
      await expect(
        withUserDb(bad as unknown as UserClaims, fn)
      ).rejects.toBeInstanceOf(ZodError)
      expect(fn).not.toHaveBeenCalled()
    }
  )
})
