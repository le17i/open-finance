import "server-only"
import { eq, sql } from "drizzle-orm"
import { userSettings } from "@/db/schema/user-settings"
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
