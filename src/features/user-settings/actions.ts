"use server"

import { refresh } from "next/cache"
import { cookies } from "next/headers"
import type { Locale } from "@/lib/i18n"
import { err, type Result } from "@/lib/result"
import { createSupabaseServerClient } from "@/lib/supabase/server"
import { getSession } from "@/server/auth"
import { LOCALE_COOKIE } from "@/server/i18n"
import { incrementCounter } from "@/server/observability"
import { updateLocale } from "./service"

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365

/**
 * Changes the signed-in user's locale and re-renders the app in it at once (ADR-0003, AC-31).
 *
 * @param input - `{ locale }` only; any other key, such as `userId`, is `invalid_input` (AC-32).
 * @returns The saved locale, or `unauthenticated` / `invalid_input`, or `internal_error` when the
 * database fails (no error text).
 */
export async function updateLocaleAction(
  input: unknown
): Promise<Result<{ preferredLocale: Locale }>> {
  const supabase = await createSupabaseServerClient()
  const session = await getSession({ supabase })
  if (!session.ok) {
    incrementCounter("user_settings_locale_update_total", {
      outcome: "unauthenticated",
    })
    return session
  }
  let result: Awaited<ReturnType<typeof updateLocale>>
  try {
    // The user comes from the session; the service validates the input strictly.
    result = await updateLocale(session.data, input)
  } catch {
    // The service already logged and counted this failure; the caller gets a fixed result.
    return err("internal_error", "Could not save the language.")
  }
  if (!result.ok) return result

  // The cookie makes this browser render the new locale even before the saved one is read.
  const store = await cookies()
  store.set(LOCALE_COOKIE, result.data.preferredLocale, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ONE_YEAR_SECONDS,
  })
  refresh()
  return result
}
