import { describe, expect, it } from "vitest"
import {
  CURRENCY_MINOR_DIGITS,
  DEFAULT_CURRENCY,
  SUPPORTED_CURRENCIES,
  currencySchema,
} from "./currencies"

describe("supported currencies", () => {
  it("BR-7: SUPPORTED_CURRENCIES is exactly USD, EUR, BRL, GBP, JPY, CAD, AUD", () => {
    expect([...SUPPORTED_CURRENCIES]).toEqual([
      "USD",
      "EUR",
      "BRL",
      "GBP",
      "JPY",
      "CAD",
      "AUD",
    ])
  })

  it("BR-7: currencySchema accepts every supported currency", () => {
    for (const code of SUPPORTED_CURRENCIES) {
      expect(currencySchema.safeParse(code).success).toBe(true)
    }
  })

  it("BR-7: currencySchema rejects lower case, empty and other codes", () => {
    for (const value of ["usd", "Brl", "", "XYZ", "CHF", " USD", 1, null]) {
      expect(currencySchema.safeParse(value).success).toBe(false)
    }
  })

  it("BR-2: the default currency is BRL", () => {
    expect(DEFAULT_CURRENCY).toBe("BRL")
  })

  it("BR-4a: minor digits are 0 for JPY and 2 for the others (ISO 4217)", () => {
    expect(CURRENCY_MINOR_DIGITS).toEqual({
      USD: 2,
      EUR: 2,
      BRL: 2,
      GBP: 2,
      JPY: 0,
      CAD: 2,
      AUD: 2,
    })
  })
})
