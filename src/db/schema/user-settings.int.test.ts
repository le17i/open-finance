import { getTableConfig } from "drizzle-orm/pg-core"
import { afterAll, describe, expect, it } from "vitest"
import { adminSql, closeAll } from "@tests/helpers/sql"
import { userSettings } from "./user-settings"

afterAll(closeAll)

describe("Drizzle schema versus database (ADR-0003, user_settings)", () => {
  it("drift: user_settings columns, types, nullability and key match the database", async () => {
    const db = await adminSql<
      { name: string; type: string; nullable: string }[]
    >`
      select column_name as name, data_type as type, is_nullable as nullable
      from information_schema.columns
      where table_schema = 'public' and table_name = 'user_settings'
      order by column_name`
    const drizzle = getTableConfig(userSettings)
      .columns.map((c) => ({
        name: c.name,
        type: c.getSQLType(),
        nullable: c.notNull ? "NO" : "YES",
      }))
      .sort((a, b) => a.name.localeCompare(b.name))
    expect(db.length).toBe(5)
    expect(drizzle).toEqual(db.map((c) => ({ ...c })))
    expect(
      getTableConfig(userSettings).columns.find((c) => c.primary)?.name
    ).toBe("user_id")
  })
})
