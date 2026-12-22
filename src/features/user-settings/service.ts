import "server-only"
import type { Locale } from "@/lib/i18n"
import { err, ok, type Result } from "@/lib/result"
import type { UserTx } from "@/server/db/with-user-db"
import {
  createLogger,
  incrementCounter,
  withSpan,
} from "@/server/observability"
import {
  findOwnSettings,
  insertOwnSettings,
  lockOwnLocale,
  markOnboardingComplete,
  setPreferredLocale,
} from "./queries"
import {
  onboardingResultSchema,
  updateLocaleSchema,
  type OnboardingResult,
  type UserSettings,
} from "./schemas"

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

/** Outcomes of a locale change, as span attribute and metric label (ADR-0003, section 8.3). */
type LocaleUpdateOutcome = "ok" | "invalid_input" | "error"

/**
 * Changes the caller's preferred locale (ADR-0003, AC-31). Only `preferred_locale` of the caller's
 * own row is written; the workspace is never touched (AC-33).
 *
 * @param session - The verified caller; the user is never taken from input.
 * @param input - `{ locale }`, validated with the strict `updateLocaleSchema`.
 * @returns The saved locale (the same value again is a no-op success), or `invalid_input`.
 * @throws When the database fails (counted as `error`, logged with a fixed code).
 */
export async function updateLocale(
  session: SettingsSession,
  input: unknown
): Promise<Result<{ preferredLocale: Locale }>> {
  const actor = { type: "user", id: session.userId } as const
  return withSpan("user_settings.update_locale", {}, async (span) => {
    const finish = (outcome: LocaleUpdateOutcome) => {
      span.setAttributes({ outcome })
      incrementCounter("user_settings_locale_update_total", { outcome })
    }
    const parsed = updateLocaleSchema.safeParse(input)
    if (!parsed.success) {
      finish("invalid_input")
      // Only the code: the rejected input is never logged (T-16, T-17).
      log.warn({
        action: "user_settings.locale.rejected",
        actor,
        message: "Locale change rejected.",
        data: { code: "invalid_input" },
      })
      return err("invalid_input", "Unsupported locale.")
    }
    const to = parsed.data.locale

    // Create, lock, compare and write in one transaction, so concurrent changes serialise.
    let from: Locale | null
    try {
      from = await session.db(async (tx) => {
        await insertOwnSettings(tx, session.userId)
        const current = await lockOwnLocale(tx, session.userId)
        if (current !== to) await setPreferredLocale(tx, session.userId, to)
        return current
      })
    } catch (error) {
      finish("error")
      log.error({
        action: "user_settings.locale.failed",
        actor,
        message: "Locale change failed.",
        data: { code: "internal_error" },
      })
      throw error
    }
    finish("ok")
    if (from !== to) {
      log.info({
        action: "user_settings.locale.changed",
        actor,
        message: "Locale changed.",
        data: { from, to },
      })
    }
    return ok({ preferredLocale: to })
  })
}

/**
 * Saves the onboarding result: the chosen locale and the completion time, in the session's
 * transaction, so a failure here rolls the whole finish back (ADR-0003, decision 11).
 *
 * @param session - The verified caller, usually bound to the finish transaction.
 * @param input - `{ locale }`, validated with the strict `onboardingResultSchema`.
 * @returns The stored completion time (the first one when onboarding was already completed).
 * @throws On invalid input, without a membership, or when the database fails.
 */
export async function saveOnboardingResult(
  session: SettingsSession,
  input: OnboardingResult
): Promise<{ onboardingCompleteAt: Date }> {
  const { locale } = onboardingResultSchema.parse(input)
  return session.db(async (tx) => {
    await insertOwnSettings(tx, session.userId)
    await setPreferredLocale(tx, session.userId, locale)
    return { onboardingCompleteAt: await markOnboardingComplete(tx) }
  })
}
