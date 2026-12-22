/**
 * BR-7 (ADR-0003, decision 1): the Postgres domain `public.currency_code` and
 * `SUPPORTED_CURRENCIES` in `src/lib/money` carry the same list, so the two can never drift.
 * Runs against the local Supabase stack.
 */
import { afterAll, describe, expect, it } from "vitest"
import { adminSql, closeAll } from "@tests/helpers/sql"
import { SUPPORTED_CURRENCIES } from "@/lib/money"

afterAll(closeAll)

/** The values listed in the domain's check constraint, sorted. */
async function domainValues(): Promise<string[]> {
  const rows = await adminSql<{ def: string }[]>`
    select pg_get_constraintdef(c.oid) as def
    from pg_constraint c
    where c.contypid = to_regtype('public.currency_code')`
  expect(rows).toHaveLength(1)
  return [...rows[0].def.matchAll(/'([^']*)'/g)].map((m) => m[1]).sort()
}

/** Tells whether Postgres accepts the value as a `currency_code`. */
async function accepts(value: string): Promise<boolean> {
  try {
    await adminSql`select ${value}::public.currency_code as v`
    return true
  } catch {
    return false
  }
}

describe("currency storage", () => {
  it("BR-7: the currency_code domain accepts exactly SUPPORTED_CURRENCIES", async () => {
    expect(await domainValues()).toEqual([...SUPPORTED_CURRENCIES].sort())
    for (const code of SUPPORTED_CURRENCIES) {
      expect(await accepts(code), code).toBe(true)
    }
  })

  it.each([["usd"], ["XYZ"], [""], ["BRL "]])(
    "BR-7: the currency_code domain rejects %j",
    async (value) => {
      expect(await accepts(value)).toBe(false)
    }
  )
})
