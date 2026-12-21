/**
 * Signals of the user-settings service (ADR-0003, section 8.1, row `ensureUserSettings`), with
 * real RLS. Only the observability door (ADR-0002) is faked.
 *
 * Contract observability must follow in `service.ts`:
 * - `ensureUserSettings`: span `user_settings.ensure`; a new row only: `info`
 *   `user_settings.settings.created` (`actor` the user, no other data) and
 *   `user_settings_created_total`. A database failure: `error` `user_settings.settings.failed`,
 *   `data = { code: "internal_error" }`, no error text.
 * - Never the email or the error text.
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
import { ensureUserSettings } from "./service"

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
