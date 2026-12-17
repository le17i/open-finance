import { describe, expect, it } from "vitest"
import { resolveLocale } from "./resolve"

describe("resolveLocale", () => {
  it("BR-12: the saved preference wins over the cookie and the header", () => {
    expect(
      resolveLocale({ saved: "pt-BR", cookie: "en-US", acceptLanguage: "en" })
    ).toBe("pt-BR")
  })

  it("BR-12: without a saved preference the cookie wins over the header", () => {
    expect(
      resolveLocale({ saved: null, cookie: "pt-BR", acceptLanguage: "en-US" })
    ).toBe("pt-BR")
  })

  it("BR-12: without saved value or cookie the Accept-Language header decides", () => {
    expect(resolveLocale({ acceptLanguage: "pt-PT" })).toBe("pt-BR")
    expect(resolveLocale({ acceptLanguage: "de-DE" })).toBe("en-US")
  })

  it("BR-12: with nothing it falls back to en-US, never empty", () => {
    expect(resolveLocale({})).toBe("en-US")
    expect(
      resolveLocale({
        saved: undefined,
        cookie: undefined,
        acceptLanguage: null,
      })
    ).toBe("en-US")
  })

  it("T-16: invalid saved and cookie values are ignored", () => {
    expect(
      resolveLocale({ saved: "fr-FR", cookie: "pt", acceptLanguage: "pt-BR" })
    ).toBe("pt-BR")
    expect(
      resolveLocale({ saved: "", cookie: "<script>", acceptLanguage: "en" })
    ).toBe("en-US")
    expect(resolveLocale({ cookie: "x".repeat(10_000) })).toBe("en-US")
  })
})
