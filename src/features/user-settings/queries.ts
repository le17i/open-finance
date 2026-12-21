import "server-only"
import { eq, sql } from "drizzle-orm"
import { userSettings } from "@/db/schema/user-settings"
import type { Locale } from "@/lib/i18n"
import type { UserTx } from "@/server/db/with-user-db"
import type { UserSettings } from "./schemas"

/**
 * Inserts the caller's settings row unless it exists; never changes an existing row (AC-40).
 *
 * @param tx - Transaction handle under RLS (`user_settings_insert`).
 * @param userId - The verified caller's id, never from input.
 * @returns Whether this call created the row.
 */
export async function insertOwnSettings(
  tx: UserTx,
  userId: string
): Promise<boolean> {
  // Raw SQL: Drizzle lists every column, and authenticated may insert user_id only.
  const rows = await tx.execute(
    sql`insert into public.user_settings (user_id) values (${userId})
        on conflict do nothing returning user_id`
  )
  return rows.length === 1
}

/**
 * Reads the caller's settings row; RLS hides every other row.
 *
 * @param tx - Transaction handle under RLS.
 * @param userId - The verified caller's id.
 * @returns The settings, or `null` when the row does not exist.
 */
export async function findOwnSettings(
  tx: UserTx,
  userId: string
): Promise<UserSettings | null> {
  const [row] = await tx
    .select({
      preferredLocale: userSettings.preferredLocale,
      onboardingCompleteAt: userSettings.onboardingCompleteAt,
    })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1)
  return row ?? null
}

/**
 * Locks the caller's row for a locale change and reads the current locale.
 *
 * @param tx - Transaction handle under RLS.
 * @param userId - The verified caller's id.
 * @returns The current locale (`null` when none is saved).
 */
export async function lockOwnLocale(
  tx: UserTx,
  userId: string
): Promise<Locale | null> {
  const [row] = await tx
    .select({ preferredLocale: userSettings.preferredLocale })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .for("update")
  return row?.preferredLocale ?? null
}

/**
 * Sets the caller's preferred locale; only that column is written.
 *
 * @param tx - Transaction handle under RLS (`user_settings_update`).
 * @param userId - The verified caller's id.
 * @param locale - The validated locale.
 * @returns How many rows changed: 1, or 0 when the row does not exist.
 */
export async function setPreferredLocale(
  tx: UserTx,
  userId: string,
  locale: Locale
): Promise<number> {
  const rows = await tx
    .update(userSettings)
    .set({ preferredLocale: locale })
    .where(eq(userSettings.userId, userId))
    .returning({ userId: userSettings.userId })
  return rows.length
}

/**
 * Calls `mark_onboarding_complete()` for the signed-in user (needs a membership; the first value wins).
 *
 * @param tx - Transaction handle under RLS.
 * @returns The stored completion time.
 */
export async function markOnboardingComplete(tx: UserTx): Promise<Date> {
  const rows = await tx.execute<{ at: string | Date }>(
    sql`select public.mark_onboarding_complete() as at`
  )
  const at = rows[0]?.at
  if (at === undefined)
    throw new Error("mark_onboarding_complete returned no row")
  return new Date(at)
}
