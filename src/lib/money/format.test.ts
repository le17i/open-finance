import { describe, expect, it } from "vitest"
import { formatMoney } from "./format"

// Intl separates the symbol and the number with a no-break space in pt-BR.
const NBSP = " "

describe("formatMoney", () => {
  it("AC-29: 123456 USD reads US$ 1.234,56 in pt-BR and $1,234.56 in en-US", () => {
    expect(formatMoney(BigInt(123456), "USD", "pt-BR")).toBe(
      `US$${NBSP}1.234,56`
    )
    expect(formatMoney(BigInt(123456), "USD", "en-US")).toBe("$1,234.56")
  })

  it("BR-4a: JPY has no decimals", () => {
    expect(formatMoney(BigInt(1234), "JPY", "en-US")).toBe("¥1,234")
  })

  it("BR-4a: two-digit currencies always show two decimals", () => {
    expect(formatMoney(BigInt(5), "EUR", "en-US")).toBe("€0.05")
    expect(formatMoney(BigInt(100), "BRL", "pt-BR")).toBe(`R$${NBSP}1,00`)
  })

  it("BR-11: negative and zero amounts are formatted", () => {
    expect(formatMoney(BigInt(-25000), "USD", "en-US")).toBe("-$250.00")
    expect(formatMoney(BigInt(0), "GBP", "en-US")).toBe("£0.00")
  })

  it("BR-4a: a large bigint keeps every digit (never goes through Number)", () => {
    expect(formatMoney(BigInt("123456789012345678901"), "USD", "en-US")).toBe(
      "$1,234,567,890,123,456,789.01"
    )
  })
})
