import { describe, expect, it } from "vitest"
import { FALLBACK_LOCALE, SUPPORTED_LOCALES, localeSchema } from "./locales"

describe("supported locales", () => {
  it("BR-12: SUPPORTED_LOCALES is en-US and pt-BR", () => {
    expect([...SUPPORTED_LOCALES]).toEqual(["en-US", "pt-BR"])
  })

  it("BR-12: the fallback locale is en-US", () => {
    expect(FALLBACK_LOCALE).toBe("en-US")
  })

  it("BR-12: localeSchema accepts the supported locales only", () => {
    expect(localeSchema.safeParse("en-US").success).toBe(true)
    expect(localeSchema.safeParse("pt-BR").success).toBe(true)
    for (const value of ["fr-FR", "pt", "en", "pt-br", "", "<script>", null]) {
      expect(localeSchema.safeParse(value).success).toBe(false)
    }
  })
})
