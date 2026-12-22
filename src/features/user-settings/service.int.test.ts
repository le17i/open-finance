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
 * - `updateLocale(session, input)`: strict `{ locale }`, `invalid_input` otherwise; creates the
 *   row when missing and writes only the caller's `preferred_locale`; `ok({ preferredLocale })`.
 * - `saveOnboardingResult(session, { locale })`: sets the locale and calls
 *   `mark_onboarding_complete()` in the session's transaction; throws (rolls back) on failure.
 */
import { randomUUID } from "node:crypto"
import { afterAll, describe, expect, it } from "vitest"
import { adminSql, closeAll } from "@tests/helpers/sql"
import { resolveLocale } from "@/lib/i18n"
import { withUserDb } from "@/server/db/with-user-db"
import {
  ensureUserSettings,
  getUserSettings,
  saveOnboardingResult,
  updateLocale,
} from "./service"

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

async function joinWorkspace(
  userId: string,
  role: "owner" | "viewer",
  workspaceId?: string
): Promise<string> {
  const id =
    workspaceId ??
    (
      await adminSql<{ id: string }[]>`
        insert into public.workspaces (name, default_currency)
        values ('Home', 'USD') returning id`
    )[0].id
  await adminSql`
    insert into public.workspace_members (workspace_id, user_id, role)
    values (${id}, ${userId}, ${role})`
  return id
}

describe("updateLocale", () => {
  it("AC-30, BR-13: two members of one workspace keep their own locale", async () => {
    const a = await newUser()
    const b = await newUser()
    const ws = await joinWorkspace(a.userId, "owner")
    await joinWorkspace(b.userId, "viewer", ws)

    expect(await updateLocale(a, { locale: "pt-BR" })).toEqual({
      ok: true,
      data: { preferredLocale: "pt-BR" },
    })
    expect(await updateLocale(b, { locale: "en-US" })).toMatchObject({
      ok: true,
    })
    expect((await getUserSettings(a)).preferredLocale).toBe("pt-BR")
    expect((await getUserSettings(b)).preferredLocale).toBe("en-US")
  })

  it("AC-31: a change is saved even before the row exists, and the same value again is ok", async () => {
    const user = await newUser()
    expect(await updateLocale(user, { locale: "pt-BR" })).toMatchObject({
      ok: true,
    })
    expect(await updateLocale(user, { locale: "pt-BR" })).toMatchObject({
      ok: true,
    })
    expect(await rowsOf(user.userId)).toEqual([{ locale: "pt-BR", done: null }])
  })

  it.each([
    ["fr-FR", { locale: "fr-FR" }],
    ["pt", { locale: "pt" }],
    ["a script tag", { locale: "<script>" }],
    ["10 KB of text", { locale: "x".repeat(10_000) }],
    ["an extra userId", { locale: "pt-BR", userId: randomUUID() }],
    ["no locale", {}],
    ["a bare string", "pt-BR"],
  ])(
    "AC-32: %s is invalid_input and the locale does not change",
    async (_label, input) => {
      const user = await newUser()
      await updateLocale(user, { locale: "en-US" })
      expect(await updateLocale(user, input)).toMatchObject({
        ok: false,
        error: { code: "invalid_input" },
      })
      expect((await getUserSettings(user)).preferredLocale).toBe("en-US")
    }
  )

  it("AC-33, BR-14: a pt-BR user keeps a USD workspace; the change touches no workspace", async () => {
    const user = await newUser()
    const ws = await joinWorkspace(user.userId, "owner")
    const before =
      await adminSql`select * from public.workspaces where id = ${ws}`
    await updateLocale(user, { locale: "pt-BR" })
    expect(
      await adminSql`select * from public.workspaces where id = ${ws}`
    ).toEqual(before)
    expect(before[0].default_currency).toBe("USD")
  })

  it("BR-16: permissions do not depend on settings", async () => {
    const user = await newUser()
    const ws = await joinWorkspace(user.userId, "viewer")
    await updateLocale(user, { locale: "pt-BR" })
    await saveOnboardingResult(user, { locale: "en-US" })
    const [m] = await adminSql<{ role: string }[]>`
      select role from public.workspace_members
      where user_id = ${user.userId} and workspace_id = ${ws}`
    expect(m.role).toBe("viewer")
  })
})

describe("saveOnboardingResult", () => {
  it("saves the locale and the completion in the session's transaction; the first completion wins", async () => {
    const user = await newUser()
    await joinWorkspace(user.userId, "owner")
    const first = await saveOnboardingResult(user, { locale: "pt-BR" })
    expect(await getUserSettings(user)).toEqual({
      preferredLocale: "pt-BR",
      onboardingCompleteAt: first.onboardingCompleteAt,
    })
    expect(first.onboardingCompleteAt).toBeInstanceOf(Date)
    const second = await saveOnboardingResult(user, { locale: "en-US" })
    expect(second).toEqual(first)
  })

  it("T-7: throws and changes nothing without a workspace", async () => {
    const user = await newUser()
    await ensureUserSettings(user)
    await expect(
      saveOnboardingResult(user, { locale: "pt-BR" })
    ).rejects.toThrow()
    expect(await rowsOf(user.userId)).toEqual([{ locale: null, done: null }])
  })

  it("AC-32: throws on an unsupported locale and changes nothing", async () => {
    const user = await newUser()
    await joinWorkspace(user.userId, "owner")
    await expect(
      saveOnboardingResult(user, { locale: "fr-FR" as "pt-BR" })
    ).rejects.toThrow()
    expect(await rowsOf(user.userId)).toEqual([])
  })
})
