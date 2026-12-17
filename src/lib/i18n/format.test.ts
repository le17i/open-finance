import { describe, expect, it } from "vitest"
import { formatDate } from "./format"

// 2026-12-05, a date stored without time, read at UTC midnight.
const DEC_5 = new Date(Date.UTC(2026, 11, 5))

describe("formatDate", () => {
  it("BR-13: short style is month and day, as in tables", () => {
    expect(formatDate(DEC_5, "en-US", "short")).toBe("Dec 5")
    expect(formatDate(DEC_5, "pt-BR", "short")).toBe("5 de dez.")
  })

  it("BR-13: long style adds the year, as in details", () => {
    expect(formatDate(DEC_5, "en-US", "long")).toBe("Dec 5, 2026")
    expect(formatDate(DEC_5, "pt-BR", "long")).toBe("5 de dez. de 2026")
  })

  it("BR-13: formats in UTC by default and in a given time zone when asked", () => {
    const lateUtc = new Date(Date.UTC(2026, 11, 5, 23, 30))
    expect(formatDate(lateUtc, "en-US", "short")).toBe("Dec 5")
    expect(
      formatDate(lateUtc, "en-US", "short", { timeZone: "Asia/Tokyo" })
    ).toBe("Dec 6")
  })
})
