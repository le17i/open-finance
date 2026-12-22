import "server-only"
import { type Dictionary } from "@/i18n/dictionaries/en-us"
import { type Locale } from "@/lib/i18n"

// One lazy import per locale, as in the Next.js guide: only the request's locale is loaded,
// and dictionaries never reach the client bundle.
const loaders: Record<Locale, () => Promise<Dictionary>> = {
  "en-US": () => import("@/i18n/dictionaries/en-us").then((m) => m.enUS),
  "pt-BR": () => import("@/i18n/dictionaries/pt-br").then((m) => m.ptBR),
}

/**
 * Loads the dictionary of a supported locale on the server.
 *
 * @param locale - The request's locale, from `getRequestLocale`.
 * @returns The locale's texts, typed by the en-US shape.
 */
export function getDictionary(locale: Locale): Promise<Dictionary> {
  return loaders[locale]()
}
