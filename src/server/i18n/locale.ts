import "server-only"
import { cookies, headers } from "next/headers"
import { type Locale, resolveLocale } from "@/lib/i18n"

/** Cookie holding the language picked before it is saved (onboarding step 1, ADR-0003 decision 7). */
export const LOCALE_COOKIE = "of_locale"

/**
 * Resolves the locale of the current request from the saved preference, the `of_locale`
 * cookie and `Accept-Language`, in that order (BR-12).
 *
 * The saved value is passed in by the route, which composes the features that store it;
 * this module never reads user data itself.
 *
 * @param saved - The user's saved locale, if the route has one.
 * @returns The effective locale; never empty.
 */
export async function getRequestLocale(saved?: string | null): Promise<Locale> {
  const [cookieStore, headerList] = await Promise.all([cookies(), headers()])
  return resolveLocale({
    saved,
    cookie: cookieStore.get(LOCALE_COOKIE)?.value,
    acceptLanguage: headerList.get("accept-language"),
  })
}
