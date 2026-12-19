import { type Locale, localeSchema } from "./locales"
import { negotiateLocale } from "./negotiate"

/** What a request knows about the user's language. Every field is untrusted and optional. */
export type LocaleSources = {
  /** The user's saved preference (`user_settings.preferred_locale`), if any. */
  saved?: string | null
  /** The `of_locale` cookie value, if any. */
  cookie?: string | null
  /** The raw `Accept-Language` header, if any. */
  acceptLanguage?: string | null
}

/**
 * Resolves the effective locale of a request: the saved preference, else the locale cookie,
 * else the browser's `Accept-Language`, else `en-US` (ADR-0003, decision 7; BR-12).
 *
 * Invalid saved or cookie values are skipped, never trusted, and the result is never empty.
 *
 * @param sources - The saved preference, the cookie and the header, as received.
 * @returns A supported locale.
 */
export function resolveLocale(sources: LocaleSources): Locale {
  for (const candidate of [sources.saved, sources.cookie]) {
    const parsed = localeSchema.safeParse(candidate)
    if (parsed.success) return parsed.data
  }
  return negotiateLocale(sources.acceptLanguage)
}
