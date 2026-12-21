import "server-only"
import type { UserTx } from "@/server/db/with-user-db"
import {
  createLogger,
  incrementCounter,
  withSpan,
} from "@/server/observability"
import { findOwnSettings, insertOwnSettings } from "./queries"
import type { UserSettings } from "./schemas"

/**
 * The verified caller. Structural, so any session with a user id and an RLS-bound `db` fits
 * (`getSession`'s web session, or the transaction-bound session onboarding passes at finish).
 */
export type SettingsSession = {
  userId: string
  db: <T>(fn: (tx: UserTx) => Promise<T>) => Promise<T>
}

const log = createLogger("user_settings.service")

/**
 * Creates the caller's settings row at sign-in when it is missing (ADR-0003, AC-40). Idempotent:
 * an existing row is never changed.
 *
 * @param session - The verified caller; the user is never taken from input.
 * @returns Whether this call created the row.
 * @throws When the database fails (logged with a fixed code, no error text).
 */
export async function ensureUserSettings(
  session: SettingsSession
): Promise<{ created: boolean }> {
  const actor = { type: "user", id: session.userId } as const
  return withSpan("user_settings.ensure", {}, async () => {
    let created: boolean
    try {
      created = await session.db((tx) => insertOwnSettings(tx, session.userId))
    } catch (error) {
      // A fixed code only: the error text could carry connection details (T-17).
      log.error({
        action: "user_settings.settings.failed",
        actor,
        message: "Settings row could not be created.",
        data: { code: "internal_error" },
      })
      throw error
    }
    if (created) {
      incrementCounter("user_settings_created_total", {})
      log.info({
        action: "user_settings.settings.created",
        actor,
        message: "Settings row created.",
      })
    }
    return { created }
  })
}

/**
 * Reads the caller's settings (ADR-0003, section 4.3).
 *
 * @param session - The verified caller; RLS returns only their row.
 * @returns The saved locale and onboarding completion; both null when nothing is saved yet.
 */
export async function getUserSettings(
  session: SettingsSession
): Promise<UserSettings> {
  const row = await session.db((tx) => findOwnSettings(tx, session.userId))
  return row ?? { preferredLocale: null, onboardingCompleteAt: null }
}
