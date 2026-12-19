import { sql } from "drizzle-orm"
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core"
import { afterAll, describe, expect, it } from "vitest"
import { adminSql, closeAll } from "@tests/helpers/sql"
import { createTestUser } from "@tests/helpers/users"
import { withUserDb } from "@/server/db/with-user-db"

afterAll(closeAll)

type DbColumn = { name: string; type: string; notNull: boolean }

/** Columns of a public table as the database reports them. */
async function dbColumns(table: string): Promise<DbColumn[]> {
  const rows = await adminSql<
    { name: string; type: string; is_nullable: string }[]
  >`
    select column_name as name, data_type as type, is_nullable
    from information_schema.columns
    where table_schema = 'public' and table_name = ${table}
    order by column_name`
  return rows.map((r) => ({
    name: r.name,
    type: r.type,
    notNull: r.is_nullable === "NO",
  }))
}

/** Columns of a Drizzle table, with SQL types normalised to information_schema names. */
function drizzleColumns(table: PgTable): DbColumn[] {
  return getTableConfig(table)
    .columns.map((c) => ({
      name: c.name,
      type: c.getSQLType(),
      notNull: c.notNull,
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

describe("Drizzle schema versus database (BR-2)", () => {
  it("BR-2: workspaces columns and types match the database", async () => {
    const { workspaces } = await import("./workspaces")
    expect(getTableConfig(workspaces).name).toBe("workspaces")
    const columns = await dbColumns("workspaces")
    expect(columns.map((c) => c.name)).toEqual([
      "created_at",
      "default_currency",
      "id",
      "name",
      "updated_at",
    ])
    expect(drizzleColumns(workspaces)).toEqual(columns)
  })

  it("drift: Drizzle defaultCurrency matches the default_currency column and its domain (ADR-0003)", async () => {
    const { workspaces } = await import("./workspaces")
    const column = getTableConfig(workspaces).columns.find(
      (c) => c.name === "default_currency"
    )
    expect(column).toMatchObject({ notNull: true, default: "BRL" })
    const [db] = await adminSql<
      {
        domain: string | null
        is_nullable: string
        column_default: string | null
      }[]
    >`
      select domain_schema || '.' || domain_name as domain, is_nullable, column_default
      from information_schema.columns
      where table_schema = 'public' and table_name = 'workspaces'
        and column_name = 'default_currency'`
    expect(db).toMatchObject({
      domain: "public.currency_code",
      is_nullable: "NO",
    })
    expect(db.column_default).toMatch(/^'BRL'/)
  })

  it("BR-2: workspace_members columns and types match the database", async () => {
    const { workspaceMembers } = await import("./workspaces")
    expect(getTableConfig(workspaceMembers).name).toBe("workspace_members")
    const columns = await dbColumns("workspace_members")
    expect(columns.map((c) => c.name)).toEqual([
      "created_at",
      "id",
      "role",
      "user_id",
      "workspace_id",
    ])
    expect(drizzleColumns(workspaceMembers)).toEqual(columns)
  })

  it("BR-2: no profile or credential table exists in public", async () => {
    const tables = await adminSql<{ table_name: string }[]>`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'`
    const names = tables.map((t) => t.table_name)
    expect(names).toEqual(
      expect.arrayContaining(["workspaces", "workspace_members"])
    )
    expect(
      names.filter((n) =>
        /profile|credential|password|secret|token|identity|users?$/.test(n)
      )
    ).toEqual([])
  })

  it("BR-2: workspace tables store no name, email or credential of the person", async () => {
    const columns = await adminSql<{ column_name: string }[]>`
      select column_name from information_schema.columns
      where table_schema = 'public'
        and table_name in ('workspaces', 'workspace_members')`
    expect(columns.length).toBeGreaterThan(0)
    expect(
      columns
        .map((c) => c.column_name)
        .filter((n) =>
          /email|full_name|display_name|avatar|password|token|secret/.test(n)
        )
    ).toEqual([])
  })
})

describe("create_workspace under concurrency", () => {
  it("AC-4: parallel calls for one user leave exactly one workspace", async () => {
    const user = await createTestUser()
    const claims = { sub: user.id, role: "authenticated" as const }

    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        withUserDb(claims, async (tx) => {
          const rows = await tx.execute(
            sql`select workspace_id, created from public.create_workspace(${`Parallel ${i}`})`
          )
          return rows[0] as { workspace_id: string; created: boolean }
        })
      )
    )

    expect(new Set(results.map((r) => r.workspace_id)).size).toBe(1)
    expect(results.filter((r) => r.created)).toHaveLength(1)

    const [{ memberships }] = await adminSql`
      select count(*)::int as memberships from public.workspace_members
      where user_id = ${user.id}`
    expect(memberships).toBe(1)
    const [{ owned }] = await adminSql`
      select count(*)::int as owned from public.workspaces
      where id = ${results[0].workspace_id}`
    expect(owned).toBe(1)
  })
})

describe("create_workspace name validation", () => {
  async function create(userId: string, name: string) {
    return withUserDb({ sub: userId, role: "authenticated" }, async (tx) => {
      const rows = await tx.execute(
        sql`select workspace_id from public.create_workspace(${name})`
      )
      return rows[0] as { workspace_id: string }
    })
  }

  it.each([
    ["a tab", "\t"],
    ["a newline", "\n"],
    ["a carriage return", "\r"],
    ["mixed whitespace", " \t \r\n \t "],
  ])(
    "AC-1: a name of only %s is rejected like an empty name and creates nothing",
    async (_label, name) => {
      const user = await createTestUser()
      await expect(create(user.id, name)).rejects.toThrow()
      const [{ count }] = await adminSql`
        select count(*)::int as count from public.workspace_members
        where user_id = ${user.id}`
      expect(count).toBe(0)
    }
  )

  it("AC-1: a name padded with spaces and tabs is stored trimmed", async () => {
    const user = await createTestUser()
    const { workspace_id } = await create(user.id, "  \t Padded name \t  ")
    const [row] = await adminSql<{ name: string }[]>`
      select name from public.workspaces where id = ${workspace_id}`
    expect(row.name).toBe("Padded name")
  })
})
