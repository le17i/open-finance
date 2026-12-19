import { z } from "zod"

/** The currencies a workspace or wallet may use (BR-7). Postgres mirrors this list in `public.currency_code`. */
export const SUPPORTED_CURRENCIES = [
  "USD",
  "EUR",
  "BRL",
  "GBP",
  "JPY",
  "CAD",
  "AUD",
] as const

/** An ISO 4217 code from {@link SUPPORTED_CURRENCIES}. */
export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number]

/** ISO 4217 minor-unit digits per currency: how many decimals one major unit has (BR-4a). */
export const CURRENCY_MINOR_DIGITS: Readonly<Record<CurrencyCode, 0 | 2>> = {
  USD: 2,
  EUR: 2,
  BRL: 2,
  GBP: 2,
  JPY: 0,
  CAD: 2,
  AUD: 2,
}

/** The currency of a workspace created without one (BR-2). */
export const DEFAULT_CURRENCY: CurrencyCode = "BRL"

/** Validates a currency code. Case-sensitive: `usd` is rejected (BR-7). */
export const currencySchema = z.enum(SUPPORTED_CURRENCIES)
