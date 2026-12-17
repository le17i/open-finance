import { FALLBACK_LOCALE, type Locale } from "./locales"

// Bounds keep parsing cheap for oversized or hostile headers (T-16).
const MAX_HEADER_LENGTH = 1024
const MAX_ENTRIES = 32

const TAG = /^[a-z]{1,8}(?:-[a-z0-9]{1,8})*$/i
const QUALITY = /^q=(0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/i

type Ranked = { q: number; index: number }

/**
 * Picks the supported locale an `Accept-Language` header prefers.
 *
 * Portuguese of any region gives `pt-BR` when its best weight is above zero and ranks above
 * every English tag (equal weights keep the header's order); anything else gives `en-US`
 * (AC-26, AC-27). Malformed entries are ignored, and only the start of a long header is read.
 *
 * @param acceptLanguage - The raw header value, if any.
 * @returns `pt-BR` or `en-US`; never throws.
 */
export function negotiateLocale(
  acceptLanguage: string | null | undefined
): Locale {
  if (!acceptLanguage) return FALLBACK_LOCALE

  let pt: Ranked | undefined
  let en: Ranked | undefined
  const entries = acceptLanguage
    .slice(0, MAX_HEADER_LENGTH)
    .split(",", MAX_ENTRIES)
  entries.forEach((entry, index) => {
    const parsed = parseEntry(entry)
    if (!parsed) return
    const ranked = { q: parsed.q, index }
    if (parsed.language === "pt" && isBetter(ranked, pt)) pt = ranked
    if (parsed.language === "en" && isBetter(ranked, en)) en = ranked
  })

  if (pt && pt.q > 0 && (!en || isBetter(pt, en))) return "pt-BR"
  return FALLBACK_LOCALE
}

function parseEntry(entry: string): { language: string; q: number } | null {
  const [tag = "", ...params] = entry.split(";").map((part) => part.trim())
  if (!TAG.test(tag)) return null
  if (params.length > 1) return null
  let q = 1
  if (params.length === 1) {
    const match = QUALITY.exec(params[0])
    if (!match) return null
    q = Number(match[1])
  }
  return { language: tag.split("-")[0].toLowerCase(), q }
}

function isBetter(candidate: Ranked, current: Ranked | undefined): boolean {
  if (!current) return true
  if (candidate.q !== current.q) return candidate.q > current.q
  return candidate.index < current.index
}
