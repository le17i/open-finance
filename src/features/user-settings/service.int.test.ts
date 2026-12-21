/**
 * Integration tests for the user-settings service (ADR-0003, Phase 3, section 4.3), against
 * the local Supabase stack with real RLS. Users are inserted directly into `auth.users`; no
 * sign-in is needed because services receive a session with a `db` bound to the user.
 *
 * Contract backend must follow (`src/features/user-settings/service.ts`):
 * - `ensureUserSettings(session)`: inserts the caller's row on conflict do nothing; never
 *   changes values; returns `{ created }`; throws on a database failure.
 * - `getUserSettings(session)`: `{ preferredLocale, onboardingCompleteAt }` of the caller,
 *   both null when there is no row.
 */
import { randomUUID } from "node:crypto"
import { afterAll, describe, expect, it } from "vitest"
import { adminSql, closeAll } from "@tests/helpers/sql"
import { resolveLocale } from "@/lib/i18n"
import { withUserDb } from "@/server/db/with-user-db"
import { ensureUserSettings, getUserSettings } from "./service"

afterAll(closeAll)

/** A user in auth.users with a session bound to them under RLS. */
async function newUser() {
  const id = randomUUID()
  await adminSql`insert into auth.users (id, email) values (${id}, ${`qa-${id}@example.test`})`
  return {
    userId: id,
    db: <T>(fn: Parameters<typeof withUserDb<T>>[1]) =>
      withUserDb({ sub: id, role: "authenticated" }, fn),
  }
}

async function rowsOf(userId: string) {
  return adminSql<{ locale: string | null; done: Date | null }[]>`
    select preferred_locale::text as locale, onboarding_complete_at as done
    from public.user_settings where user_id = ${userId}`
}

/** Stores values as onboarding or a locale change would. */
async function saveDirectly(userId: string, locale: string, done: Date | null) {
  await adminSql`
    update public.user_settings set preferred_locale = ${locale}, onboarding_complete_at = ${done}
    where user_id = ${userId}`
}

describe("ensureUserSettings", () => {
  it("AC-40: creates one row with no locale and no completion; a later call keeps the values", async () => {
    const user = await newUser()
    await expect(ensureUserSettings(user)).resolves.toEqual({ created: true })
    expect(await rowsOf(user.userId)).toEqual([{ locale: null, done: null }])

    const done = new Date("2026-12-01T10:00:00Z")
    await saveDirectly(user.userId, "pt-BR", done)
    await expect(ensureUserSettings(user)).resolves.toEqual({ created: false })
    expect(await rowsOf(user.userId)).toEqual([{ locale: "pt-BR", done }])
  })

  it("AC-40: parallel calls leave exactly one row", async () => {
    const user = await newUser()
    const results = await Promise.all(
      Array.from({ length: 5 }, () => ensureUserSettings(user))
    )
    expect(results.filter((r) => r.created)).toHaveLength(1)
    expect(await rowsOf(user.userId)).toHaveLength(1)
  })

  it("AC-40: throws when the database fails", async () => {
    const user = await newUser()
    const broken = { ...user, db: () => Promise.reject(new Error("down")) }
    await expect(ensureUserSettings(broken)).rejects.toThrow()
  })
})

describe("getUserSettings", () => {
  it("AC-40: a user without a row reads no locale and no completion", async () => {
    const user = await newUser()
    expect(await getUserSettings(user)).toEqual({
      preferredLocale: null,
      onboardingCompleteAt: null,
    })
  })

  it("AC-31: a saved locale is what a new session on another device resolves", async () => {
    const user = await newUser()
    await ensureUserSettings(user)
    await saveDirectly(user.userId, "pt-BR", null)
    const { preferredLocale } = await getUserSettings(user)
    expect(
      resolveLocale({ saved: preferredLocale, acceptLanguage: "en-US" })
    ).toBe("pt-BR")
  })

  it("BR-16: each user reads only their own row", async () => {
    const a = await newUser()
    const b = await newUser()
    await ensureUserSettings(a)
    await ensureUserSettings(b)
    await saveDirectly(a.userId, "pt-BR", new Date("2026-12-01T10:00:00Z"))
    await saveDirectly(b.userId, "en-US", null)
    expect(await getUserSettings(a)).toEqual({
      preferredLocale: "pt-BR",
      onboardingCompleteAt: new Date("2026-12-01T10:00:00Z"),
    })
    expect(await getUserSettings(b)).toEqual({
      preferredLocale: "en-US",
      onboardingCompleteAt: null,
    })
  })
})
