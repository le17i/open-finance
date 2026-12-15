import { CURRENCY_MINOR_DIGITS, type CurrencyCode } from "./currencies"

/**
 * Formats an amount in minor units for display, with the currency's minor-unit digits (BR-4a).
 *
 * The amount goes to `Intl.NumberFormat` as an exact decimal string, never through `Number`,
 * so large values keep every digit.
 *
 * @param minor - Amount in integer minor units (cents; yen for `JPY`).
 * @param currency - Supported currency of the amount.
 * @param locale - BCP 47 locale of the reader, e.g. `en-US` or `pt-BR`.
 * @returns The localized text, e.g. `$1,234.56` (en-US) or `US$ 1.234,56` (pt-BR).
 */
export function formatMoney(
  minor: bigint,
  currency: CurrencyCode,
  locale: string
): string {
  const digits = CURRENCY_MINOR_DIGITS[currency]
  const formatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
  return formatter.format(toDecimalString(minor, digits))
}

// Minor units as an exact decimal string: -25000 with 2 digits is "-250.00".
function toDecimalString(minor: bigint, digits: number): `${number}` {
  const negative = minor < BigInt(0)
  const abs = (negative ? -minor : minor).toString().padStart(digits + 1, "0")
  const whole = abs.slice(0, abs.length - digits)
  const fraction = abs.slice(abs.length - digits)
  const text = digits > 0 ? `${whole}.${fraction}` : whole
  return `${negative ? "-" : ""}${text}` as `${number}`
}
