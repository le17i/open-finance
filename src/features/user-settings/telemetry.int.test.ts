/**
 * Signals of the user-settings service (ADR-0003, section 8.1, row `ensureUserSettings`), with
 * real RLS. Only the observability door (ADR-0002) is faked.
 *
 * Contract observability must follow in `service.ts`:
 * - `ensureUserSettings`: span `user_settings.ensure`; a new row only: `info`
 *   `user_settings.settings.created` (`actor` the user, no other data) and
 *   `user_settings_created_total`. A database failure: `error` `user_settings.settings.failed`,
 *   `data = { code: "internal_error" }`, no error text.
 * - `updateLocale`: span `user_settings.update_locale` (attribute `outcome`) and one
 *   `user_settings_locale_update_total{outcome}` (`ok`, `invalid_input`, `error`). A change: `info`
 *   `user_settings.locale.changed`, `data = { from, to }` (codes; `from` null when none); a
 *   rejection: `warn` `user_settings.locale.rejected`, `data = { code }`; a database failure:
 *   `error` `user_settings.locale.failed`, `data = { code: "internal_error" }`.
 * - Never the email, the rejected input or the error text.
 */
import { randomUUID } from "node:crypto"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import {
  countersOf,
  expectAllowlisted,
  expectNoPersonalData,
  logsOf,
} from "@tests/helpers/signals"
import { adminSql, closeAll } from "@tests/helpers/sql"
import { withUserDb } from "@/server/db/with-user-db"
import { ensureUserSettings, updateLocale } from "./service"

const fake = await vi.hoisted(async () => {
  const { createFakeObservability } = await import("@/server/observability")
  return createFakeObservability()
})
vi.mock("@/server/observability", () => fake.module)

afterAll(closeAll)
beforeEach(() => fake.reset())

async function newUser() {
  const id = randomUUID()
  const email = `qa-${id}@example.test`
  await adminSql`insert into auth.users (id, email) values (${id}, ${email})`
  return {
    userId: id,
    email,
    db: <T>(fn: Parameters<typeof withUserDb<T>>[1]) =>
      withUserDb({ sub: id, role: "authenticated" }, fn),
  }
}

describe("ensureUserSettings signals", () => {
  it("logs and counts a new row once, never a repeat", async () => {
    const user = await newUser()
    await ensureUserSettings(user)
    await ensureUserSettings(user)

    expect(logsOf(fake, "user_settings.settings.created")).toMatchObject([
      { level: "info", actor: { type: "user", id: user.userId } },
    ])
    // The event carries no data at all, not even an allowlisted field.
    expect(
      logsOf(fake, "user_settings.settings.created").map((e) => e.data)
    ).toEqual([undefined])
    expect(countersOf(fake, "user_settings_created_total")).toHaveLength(1)
    expect(
      fake.spans.filter((s) => s.name === "user_settings.ensure")
    ).toHaveLength(2)
    expectAllowlisted(fake)
    expectNoPersonalData(fake, [user.email])
  })

  it("logs a database failure with a fixed code and no error text", async () => {
    const user = await newUser()
    const broken = {
      ...user,
      db: () => Promise.reject(new Error("connection to db.internal lost")),
    }
    await expect(ensureUserSettings(broken)).rejects.toThrow()
    expect(logsOf(fake, "user_settings.settings.failed")).toMatchObject([
      { level: "error", data: { code: "internal_error" } },
    ])
    expectNoPersonalData(fake, ["db.internal", "connection", user.email])
  })
})

describe("updateLocale signals", () => {
  it("logs from and to on a change, nothing on the same value, and counts ok each time", async () => {
    const user = await newUser()
    await updateLocale(user, { locale: "pt-BR" })
    await updateLocale(user, { locale: "en-US" })
    await updateLocale(user, { locale: "en-US" })

    expect(
      logsOf(fake, "user_settings.locale.changed").map((e) => e.data)
    ).toEqual([
      { from: null, to: "pt-BR" },
      { from: "pt-BR", to: "en-US" },
    ])
    expect(countersOf(fake, "user_settings_locale_update_total")).toEqual([
      { outcome: "ok" },
      { outcome: "ok" },
      { outcome: "ok" },
    ])
    expect(
      fake.spans.find((s) => s.name === "user_settings.update_locale")
    ).toMatchObject({ attributes: { outcome: "ok" } })
    expectAllowlisted(fake)
    expectNoPersonalData(fake, [user.email])
  })

  it("T-16, T-17: a rejection logs the code only, never the input", async () => {
    const user = await newUser()
    const hostile = "<script>ana@example.test</script>"
    await updateLocale(user, { locale: hostile })
    expect(logsOf(fake, "user_settings.locale.rejected")).toMatchObject([
      { level: "warn", data: { code: "invalid_input" } },
    ])
    expect(countersOf(fake, "user_settings_locale_update_total")).toEqual([
      { outcome: "invalid_input" },
    ])
    expectAllowlisted(fake)
    expectNoPersonalData(fake, [hostile, "script", user.email])
  })

  it("a database failure is counted as error and logged with a fixed code", async () => {
    const user = await newUser()
    const broken = {
      ...user,
      db: () => Promise.reject(new Error("connection to db.internal lost")),
    }
    await expect(updateLocale(broken, { locale: "pt-BR" })).rejects.toThrow()
    expect(countersOf(fake, "user_settings_locale_update_total")).toEqual([
      { outcome: "error" },
    ])
    expect(logsOf(fake, "user_settings.locale.failed")).toMatchObject([
      { level: "error", data: { code: "internal_error" } },
    ])
    expectNoPersonalData(fake, ["db.internal", "connection"])
  })
})
