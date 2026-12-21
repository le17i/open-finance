/**
 * BR-12 (ADR-0003, decision 1): the Postgres domain `public.locale_code` and
 * `SUPPORTED_LOCALES` in `src/lib/i18n` carry the same list, so the two can never drift.
 * Runs against the local Supabase stack.
 */
import { afterAll, describe, expect, it } from "vitest"
import { adminSql, closeAll } from "@tests/helpers/sql"
import { SUPPORTED_LOCALES } from "@/lib/i18n"

afterAll(closeAll)

/** The values listed in the domain's check constraint, sorted. */
async function domainValues(): Promise<string[]> {
  const rows = await adminSql<{ def: string }[]>`
    select pg_get_constraintdef(c.oid) as def
    from pg_constraint c
    where c.contypid = to_regtype('public.locale_code')`
  expect(rows).toHaveLength(1)
  return [...rows[0].def.matchAll(/'([^']*)'/g)].map((m) => m[1]).sort()
}

/** Tells whether Postgres accepts the value as a `locale_code`; any error but a check violation is rethrown. */
async function accepts(value: string): Promise<boolean> {
  try {
    await adminSql`select ${value}::public.locale_code as v`
    return true
  } catch (error) {
    // 23514 = check_violation: the only error that means "not a supported locale".
    if ((error as { code?: string }).code === "23514") return false
    throw error
  }
}

describe("locale storage", () => {
  it("BR-12: the locale_code domain accepts exactly SUPPORTED_LOCALES", async () => {
    expect(await domainValues()).toEqual([...SUPPORTED_LOCALES].sort())
    for (const locale of SUPPORTED_LOCALES) {
      expect(await accepts(locale), locale).toBe(true)
    }
  })

  it.each([["fr-FR"], ["pt"], ["pt-br"], [""]])(
    "AC-32: the locale_code domain rejects %j",
    async (value) => {
      expect(await accepts(value)).toBe(false)
    }
  )
})
