import { type Locale } from "./locales"

/** `short`: month and day, for tables. `long`: with the year, for details. */
export type DateStyle = "short" | "long"

const STYLES: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  short: { month: "short", day: "numeric" },
  long: { month: "short", day: "numeric", year: "numeric" },
}

/**
 * Formats a date for display in the user's locale (v0 handoff, section 8):
 * `Dec 5` / `5 de dez.` (short) and `Dec 5, 2026` / `5 de dez. de 2026` (long).
 *
 * @param date - The date to show.
 * @param locale - The reader's locale.
 * @param style - `short` (month and day) or `long` (with the year).
 * @param options - `timeZone` to read the date in; defaults to `UTC`, which is right for
 *   values stored as `date` (no time).
 * @returns The localized text.
 */
export function formatDate(
  date: Date,
  locale: Locale,
  style: DateStyle,
  options: { timeZone?: string } = {}
): string {
  return new Intl.DateTimeFormat(locale, {
    ...STYLES[style],
    timeZone: options.timeZone ?? "UTC",
  }).format(date)
}
