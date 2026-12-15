import { describe, expect, it } from "vitest"
import { MAX_ABS_MINOR_UNITS, parseMoneyInput } from "./parse"

function parsed(
  text: string,
  currency: Parameters<typeof parseMoneyInput>[1],
  locale: string
) {
  const result = parseMoneyInput(text, currency, locale)
  return result.ok ? result.data : result.error.code
}

describe("parseMoneyInput", () => {
  it("R-4: locale separators, 1.234,56 in pt-BR and 1,234.56 in en-US give 123456", () => {
    expect(parsed("1.234,56", "BRL", "pt-BR")).toBe(BigInt(123456))
    expect(parsed("1,234.56", "USD", "en-US")).toBe(BigInt(123456))
  })

  it("R-4: plain digits, fewer decimals and surrounding spaces are accepted", () => {
    expect(parsed("1234", "USD", "en-US")).toBe(BigInt(123400))
    expect(parsed("1234,5", "BRL", "pt-BR")).toBe(BigInt(123450))
    expect(parsed("  12.30 ", "EUR", "en-US")).toBe(BigInt(1230))
    expect(parsed("1.234.567", "BRL", "pt-BR")).toBe(BigInt(123456700))
  })

  it("BR-11: a leading minus gives a negative amount; zero is accepted", () => {
    expect(parsed("-250.00", "USD", "en-US")).toBe(BigInt(-25000))
    expect(parsed("-250,00", "BRL", "pt-BR")).toBe(BigInt(-25000))
    expect(parsed("0", "USD", "en-US")).toBe(BigInt(0))
    expect(parsed("-0", "USD", "en-US")).toBe(BigInt(0))
  })

  it("R-4: no float is used, so values floats get wrong stay exact", () => {
    // 0.29 * 100 and 1.15 * 100 are not integers in binary floating point.
    expect(parsed("0.29", "USD", "en-US")).toBe(BigInt(29))
    expect(parsed("1.15", "USD", "en-US")).toBe(BigInt(115))
    expect(parsed("9.999.999.999.999,99", "BRL", "pt-BR")).toBe(
      BigInt("999999999999999")
    )
  })

  it("BR-4a: more decimals than the currency allows are rejected", () => {
    expect(parsed("12.345", "USD", "en-US")).toBe("amount_too_many_decimals")
    expect(parsed("1.5", "JPY", "en-US")).toBe("amount_too_many_decimals")
    expect(parsed("1,5", "JPY", "pt-BR")).toBe("amount_too_many_decimals")
  })

  it("BR-4a: JPY accepts whole amounts in its own minor unit", () => {
    expect(parsed("1,234", "JPY", "en-US")).toBe(BigInt(1234))
    expect(parsed("-5", "JPY", "en-US")).toBe(BigInt(-5))
  })

  it("R-4: 1,234 in pt-BR is read as a decimal comma, not a group", () => {
    expect(parsed("1,234", "BRL", "pt-BR")).toBe("amount_too_many_decimals")
    expect(parsed("1,234", "USD", "en-US")).toBe(BigInt(123400))
  })

  it("R-4: empty text, letters and misplaced separators are rejected", () => {
    for (const text of [
      "",
      "   ",
      "abc",
      "12a",
      "1e5",
      "--1",
      "+1",
      "1-",
      "1.",
      ".5",
      "1..2",
      "1,23,456.00",
      "12,34.56",
      "1.234.56",
      "1 234",
      "$12",
      "NaN",
      "Infinity",
    ]) {
      expect(parsed(text, "USD", "en-US"), text).toBe("amount_invalid")
    }
    expect(parsed("1234.56", "BRL", "pt-BR")).toBe("amount_invalid")
  })

  it("R-4: absolute values above 10^15 minor units are rejected", () => {
    expect(MAX_ABS_MINOR_UNITS).toBe(BigInt(10) ** BigInt(15))
    expect(parsed("10000000000000.00", "USD", "en-US")).toBe(
      BigInt(10) ** BigInt(15)
    )
    expect(parsed("10000000000000.01", "USD", "en-US")).toBe("amount_too_large")
    expect(parsed("-10000000000000.01", "USD", "en-US")).toBe(
      "amount_too_large"
    )
    expect(parsed("1000000000000001", "JPY", "en-US")).toBe("amount_too_large")
  })

  it("T-20: text longer than 32 characters is rejected before parsing", () => {
    expect(parsed("1".repeat(33), "USD", "en-US")).toBe("amount_invalid")
    expect(parsed("1".repeat(10_000), "USD", "en-US")).toBe("amount_invalid")
  })
})
