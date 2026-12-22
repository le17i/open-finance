import "server-only"

export type { Dictionary } from "@/i18n/dictionaries/en-us"
export { getDictionary } from "./dictionaries"
export { LOCALE_COOKIE, getRequestLocale } from "./locale"
