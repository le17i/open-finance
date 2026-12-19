import { z } from "zod"

/** The locales a user may choose (BR-12). Postgres will mirror this list in `public.locale_code`. */
export const SUPPORTED_LOCALES = ["en-US", "pt-BR"] as const

/** A BCP 47 tag from {@link SUPPORTED_LOCALES}. */
export type Locale = (typeof SUPPORTED_LOCALES)[number]

/** The locale used when nothing else decides (BR-12). */
export const FALLBACK_LOCALE: Locale = "en-US"

/** Validates a locale. Case-sensitive: `pt-br` and `pt` are rejected. */
export const localeSchema = z.enum(SUPPORTED_LOCALES)
