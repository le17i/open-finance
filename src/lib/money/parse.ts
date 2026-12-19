import { err, ok, type Result } from "@/lib/result"
import { CURRENCY_MINOR_DIGITS, type CurrencyCode } from "./currencies"

/** Largest absolute amount accepted from user input: 10^15 minor units. */
export const MAX_ABS_MINOR_UNITS = BigInt(10) ** BigInt(15)

/** Longest text accepted, before any parsing (T-20). */
const MAX_INPUT_LENGTH = 32

type Separators = { group: string; decimal: string }

/**
 * Turns money typed by a user into exact integer minor units, without floats.
 *
 * Accepts digits with the locale's group and decimal separators (`1.234,56` in pt-BR,
 * `1,234.56` in en-US), an optional leading `-` (BR-11) and at most the currency's
 * minor-unit digits (none for `JPY`, BR-4a). `1,234` in pt-BR is read as a decimal
 * comma, so it has too many decimals for a two-digit currency.
 *
 * @param text - What the user typed.
 * @param currency - Currency of the amount; decides how many decimals are allowed.
 * @param locale - BCP 47 locale whose separators the text uses.
 * @returns The amount in minor units, or `amount_invalid`, `amount_too_many_decimals`
 *   or `amount_too_large` (absolute value above {@link MAX_ABS_MINOR_UNITS}).
 */
export function parseMoneyInput(
  text: string,
  currency: CurrencyCode,
  locale: string
): Result<bigint> {
  const input = text.trim()
  if (input.length === 0 || input.length > MAX_INPUT_LENGTH) {
    return err("amount_invalid", "Enter an amount.")
  }

  const match = amountPattern(separatorsFor(locale)).exec(input)
  if (!match?.groups) return err("amount_invalid", "Enter a valid amount.")

  const { sign, whole, fraction = "" } = match.groups
  const digits = CURRENCY_MINOR_DIGITS[currency]
  if (fraction.length > digits) {
    return err(
      "amount_too_many_decimals",
      `Use at most ${digits} decimal places.`
    )
  }

  const unsigned = BigInt(stripGroups(whole) + fraction.padEnd(digits, "0"))
  if (unsigned > MAX_ABS_MINOR_UNITS) {
    return err("amount_too_large", "The amount is too large.")
  }
  return ok(sign ? -unsigned : unsigned)
}

function separatorsFor(locale: string): Separators {
  const parts = new Intl.NumberFormat(locale).formatToParts(1234.5)
  return {
    group: parts.find((part) => part.type === "group")?.value ?? ",",
    decimal: parts.find((part) => part.type === "decimal")?.value ?? ".",
  }
}

// Either plain digits, or 1 to 3 digits followed by groups of exactly 3; then an optional
// decimal separator with at least one digit. Anchored and without nested quantifiers.
function amountPattern({ group, decimal }: Separators): RegExp {
  const g = escapeRegExp(group)
  const d = escapeRegExp(decimal)
  return new RegExp(
    `^(?<sign>-)?(?<whole>\\d{1,3}(?:${g}\\d{3})+|\\d+)(?:${d}(?<fraction>\\d+))?$`
  )
}

function stripGroups(whole: string): string {
  return whole.replace(/\D/g, "")
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}
